use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    os::windows::{io::AsRawHandle, process::CommandExt},
    process::{Child, ChildStdout, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{ipc::Channel, AppHandle, Manager};
use windows_sys::Win32::{Foundation::CloseHandle, System::JobObjects::*};

struct Job(usize);

impl Job {
    fn attach(child: &Child) -> Result<Self, ()> {
        // A non-inheritable handle stays with the host. Job drop covers host failure.
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() {
                return Err(());
            }
            let job = Self(handle as usize);
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let configured = SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                &limits as *const _ as _,
                std::mem::size_of_val(&limits) as u32,
            );
            if configured == 0 || AssignProcessToJobObject(handle, child.as_raw_handle()) == 0 {
                return Err(());
            }
            Ok(job)
        }
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        // Job owns the only copy of this handle.
        unsafe { CloseHandle(self.0 as _); }
    }
}

struct Process {
    child: Child,
    _job: Job,
    ready: bool,
}

impl Process {
    fn write(&mut self, msg: &Value) -> Result<(), ()> {
        let mut data = serde_json::to_vec(msg).map_err(|_| ())?;
        if data.len() > 264_000 {
            return Err(());
        }
        data.push(b'\n');
        self.child.stdin.as_mut().ok_or(())?.write_all(&data).map_err(|_| ())
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        // EOF uses the same graceful shutdown path as an explicit quit frame.
        self.child.stdin.take();
        for _ in 0..60 {
            if matches!(self.child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default)]
struct Owner {
    process: Option<Process>,
    epoch: u64,
    requests: HashMap<String, Channel<Value>>,
    closing: bool,
}

impl Owner {
    fn stop(&mut self) {
        self.epoch += 1;
        for (_, tx) in self.requests.drain() {
            let _ = tx.send(json!({"type":"failed","code":"offline"}));
        }
        self.process.take();
    }
}

#[derive(Default, Clone)]
pub struct Host(Arc<Mutex<Owner>>);

impl Host {
    pub fn shutdown(&self) {
        let mut owner = self.0.lock().unwrap();
        owner.closing = true;
        owner.stop();
    }

    pub fn ready(&self) -> bool {
        self.0.lock().unwrap().process.as_ref().is_some_and(|p| p.ready)
    }

    pub fn start(&self, app: &AppHandle) -> Result<(), ()> {
        let mut owner = self.0.lock().unwrap();
        if owner.closing {
            return Err(());
        }
        if owner.process.is_some() {
            return Ok(());
        }
        let dir = app.path().resource_dir().map_err(|_| ())?;
        let entry = dir.join("backend/server/desktop.js");
        if !entry.is_file() {
            return Err(());
        }
        let mut child = Command::new(dir.join("jarvis-node.exe"))
            .arg(entry)
            .current_dir(&dir)
            .env_clear()
            .env("SystemRoot", std::env::var_os("SystemRoot").ok_or(())?)
            .creation_flags(0x08000000) // CREATE_NO_WINDOW
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| ())?;

        // Node waits for this pipe handshake before it opens any listener.
        let job = Job::attach(&child).map_err(|_| {
            let _ = child.kill();
            let _ = child.wait();
        })?;
        let stdout = child.stdout.take().unwrap();
        let mut process = Process { child, _job: job, ready: false };
        process.write(&json!({"kind":"start"}))?;
        owner.process = Some(process);
        owner.epoch += 1;
        let epoch = owner.epoch;
        let reader = self.clone();
        thread::spawn(move || reader.read_events(stdout, epoch));

        let shared = self.0.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(11));
            let mut state = shared.lock().unwrap();
            if state.epoch == epoch && state.process.as_ref().is_some_and(|p| !p.ready) {
                state.stop();
            }
        });
        Ok(())
    }

    fn read_events(&self, stdout: ChildStdout, epoch: u64) {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let Ok(frame) = serde_json::from_str::<Value>(&line) else { break };
            let Some(id) = frame["id"].as_str() else { break };
            let mut state = self.0.lock().unwrap();
            if state.epoch != epoch {
                return;
            }
            if id == "ready" {
                if let Some(p) = state.process.as_mut() {
                    p.ready = true;
                }
                continue;
            }
            if let Some(channel) = state.requests.get(id) {
                let event = &frame["event"];
                let done = matches!(event["type"].as_str(), Some("failed" | "completed" | "cancelled"));
                if channel.send(event.clone()).is_err() || done {
                    state.requests.remove(id);
                }
            }
        }
        let mut state = self.0.lock().unwrap();
        if state.epoch == epoch {
            state.stop();
        }
    }

    pub fn send(&self, id: String, kind: String, data: Value, events: Channel<Value>) -> Result<(), ()> {
        if !valid(&kind, &id) {
            return Err(());
        }
        let mut owner = self.0.lock().unwrap();
        if kind != "cancel" && (owner.requests.len() >= 8 || owner.requests.contains_key(&id)) {
            return Err(());
        }
        let process = owner.process.as_mut().filter(|p| p.ready).ok_or(())?;
        process.write(&json!({"kind":kind,"id":id,"data":data}))?;
        if kind != "cancel" {
            owner.requests.insert(id, events);
        }
        Ok(())
    }
}

fn valid(kind: &str, id: &str) -> bool {
    matches!(kind, "stream" | "clear" | "cancel")
        && id.len() == 36
        && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixed_operations() {
        let id = "12345678-1234-1234-1234-123456789abc";
        assert!(valid("stream", id));
        assert!(!valid("shell", id));
        assert!(!valid("stream", "ready"));
        assert!(!valid("clear", ""));
    }

    #[test]
    fn stopped_state_is_offline() {
        let host = Host::default();
        host.shutdown();
        assert!(!host.ready());
        assert!(host.0.lock().unwrap().closing);
    }
}

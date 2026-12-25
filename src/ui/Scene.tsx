import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { adapt, levels, states, type Quality, type Activity } from "./activity";
export type SceneProps = {
  level?: { current: number };
  state: Activity;
  quality: Quality;
  paused: boolean;
  still: boolean;
  intensity: string;
  expanded: boolean;
  angle: number;
  lost: () => void;
};
const satellite = new T.OctahedronGeometry(1);
const tau = Math.PI * 2;
const vertex = `
varying vec3 normalV;
varying vec3 p;
void main(){
 p=position;
 normalV=normalMatrix * normal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragment = `
varying vec3 normalV;
varying vec3 p;
uniform float clock;
uniform vec3 accent;
void main(){
 vec3 n=normalize(normalV);
 float facing=max(0.,n.z);
 float rim=pow(1.-facing,2.);
 vec3 a=normalize(p);
 float t=clock*.7;
 float y=a.y+.14*sin(5.*a.x+2.*a.z+t)+.085*sin(6.*a.z-4.*a.x-t)+.028*sin(11.*a.y+4.*a.x-t);
 float z=a.z+.16*cos(4.*a.y-2.*a.x+t)+.1*sin(a.x*4.+t);
 float lines=pow(.5+.5*cos(y*97.),7.);
 float interference=pow(.5+.5*sin(z*74.+a.x*7.),10.);
 float wave=.5+.5*cos(14.*y+sin(3.*a.z+t)+t);
 float hot=pow(facing,14.);
 float scan=.8+.2*cos(gl_FragCoord.y*3.14159);
 vec3 col=accent*(.075+lines*(.24+.62*wave)+.15*interference+rim*2.+.28*pow(wave,4.));
 col+=vec3(.015,.045,.16)*(1.+sin(10.*z+t));
 col+=mix(accent,vec3(1.),.48)*(pow(facing,55.)*1.95+hot*(.56+.18*sin(t*3.)));
 gl_FragColor=vec4(col*scan,1.);
}`;

function orbit(radius: number, variant: number) {
  const vertices: number[] = [],
    colors: number[] = [];
  function segment(
    a: number,
    b: number,
    r: number,
    s: number,
    strength: number,
  ) {
    vertices.push(
      r * Math.cos(a),
      r * Math.sin(a),
      0,
      s * Math.cos(b),
      s * Math.sin(b),
      0,
    );
    for (let k = 0; k < 2; k++) colors.push(strength, strength, strength);
  }
  for (let i = 0; i < 360; i++) {
    const a = (tau * i) / 360,
      b = (tau * (i + 1)) / 360;
    segment(a, b, radius, radius, 0.32);
    if (i % 3 === 0 && variant !== 2)
      segment(
        a,
        a,
        radius + 0.012,
        radius + (i % 30 === 0 ? 0.089 : 0.037),
        i % 15 === 0 ? 0.96 : 0.48,
      );
    if ((i + variant * 31) % 120 < 42) {
      for (let j = 0; j < 4; j++)
        segment(
          a,
          b,
          radius - 0.032 - j * 0.005,
          radius - 0.032 - j * 0.005,
          0.6,
        );
    }
    if (i % 8 < 5) segment(a, b, radius + 0.107, radius + 0.107, 0.29);
  }
  return {
    vertices: new Float32Array(vertices),
    colors: new Float32Array(colors),
  };
}
function Orbit({
  radius,
  variant,
  color,
}: {
  radius: number;
  variant: number;
  color: string;
}) {
  const { vertices, colors } = useMemo(
    () => orbit(radius, variant),
    [radius, variant],
  );
  return (
    <>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[vertices, 3]} />
          <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          vertexColors
          color={color}
          transparent
          opacity={0.88}
          depthWrite={false}
          blending={T.AdditiveBlending}
        />
      </lineSegments>
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          geometry={satellite}
          scale={i === 0 ? 0.068 : 0.034}
          position={[
            radius * Math.cos((i * tau) / 3),
            radius * Math.sin((i * tau) / 3),
            0,
          ]}
          rotation={[0, 0, (i * tau) / 3]}
        >
          <meshBasicMaterial
            color={i === 0 ? "white" : color}
            wireframe={i === 0}
          />
        </mesh>
      ))}
    </>
  );
}
function cloud(count: number) {
  let seed = 7331;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const points: number[] = [],
    links: number[] = [],
    outer: number[] = [];
  const nodes: T.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const r =
      i < 160 ? 1.22 + rand() * 0.33 : 1.04 + Math.pow(rand(), 2) * 1.42;
    const point = new T.Vector3().setFromSphericalCoords(
      r,
      Math.acos(2 * rand() - 1),
      rand() * tau,
    );
    points.push(...point.toArray());
    if (i < 160) {
      for (const other of nodes)
        if (point.distanceToSquared(other) < 0.22)
          links.push(...point.toArray(), ...other.toArray());
      nodes.push(point);
    }
    outer.push((rand() - 0.5) * 12, (rand() - 0.5) * 11, -1 - rand() * 4);
  }
  return [points, links, outer].map((array) => new Float32Array(array));
}
function Field({
  level,
  state,
  paused,
  still,
  intensity,
  expanded,
  angle,
  lost,
  quality,
  onQuality,
}: SceneProps & { onQuality: (fps: number) => void }) {
  const { gl, invalidate, size } = useThree();
  const assembly = useRef<T.Group>(null!),
    sphere = useRef<T.Mesh>(null!),
    halo = useRef<T.Group>(null!);
  const rings = useRef<T.Group[]>([]);
  const elapsed = useRef(0),
    stats = useRef({ seconds: 0, frames: 0 });
  const [points, links, stars] = useMemo(
    () => cloud(levels[quality].particles),
    [quality],
  );
  const [, tint, rate] = states[state];
  const uniforms = useMemo(
    () => ({ clock: { value: 0 }, accent: { value: new T.Color() } }),
    [],
  );
  const target = useMemo(() => new T.Color(tint), [tint]);
  useEffect(() => {
    const element = gl.domElement;
    element.addEventListener("webglcontextlost", lost);
    return () => element.removeEventListener("webglcontextlost", lost);
  }, [gl, lost]);
  useEffect(() => {
    invalidate();
  }, [invalidate, state, still, angle, expanded, size]);
  useFrame(({ camera, pointer }, delta) => {
    if (paused) return;
    const canvas = gl.domElement;
    const dt = Math.min(delta, 0.05);
    const speed =
      (intensity === "Low" ? 0.4 : intensity === "High" ? 1.65 : 1) * rate;
    const ease = still ? 1 : 1 - Math.exp(-dt * 5);
    if (!still) elapsed.current += dt * speed;
    const t = elapsed.current;
    const ratio = Math.max(1, size.height / Math.max(1, size.width));
    camera.position.z = T.MathUtils.lerp(
      camera.position.z,
      (expanded ? 6.55 : 7.25) * ratio,
      ease,
    );
    camera.position.x = T.MathUtils.lerp(
      camera.position.x,
      still ? 0 : pointer.x * 0.5,
      ease,
    );
    camera.position.y = T.MathUtils.lerp(
      camera.position.y,
      still ? 0 : pointer.y * 0.42,
      ease,
    );
    camera.lookAt(0, 0, 0);
    assembly.current.rotation.y = T.MathUtils.lerp(
      assembly.current.rotation.y,
      angle,
      ease,
    );
    sphere.current.rotation.y = t * 0.14;
    sphere.current.scale.setScalar(
      1 +
        (still ? 0 : (level?.current ?? 0) * 0.28) +
        0.025 * Math.sin(t * 2) +
        (state === "generating" ? 0.06 : 0),
    );
    uniforms.clock.value = t;
    uniforms.accent.value.lerp(target, ease);
    halo.current.rotation.set(t * 0.04, t * 0.085, t * 0.03);
    rings.current.forEach((ring, i) => {
      ring.rotation.z = t * (i % 2 === 0 ? 0.17 : -0.22) * (1 + i * 0.18);
      ring.rotation.x = [0.18, 1.21, -0.89][i] + Math.sin(t * 0.21 + i) * 0.14;
    });
    const s = stats.current;
    canvas.dataset.frames = String(Number(canvas.dataset.frames ?? 0) + 1);
    if (!still && delta < 1) {
      s.seconds += delta;
      s.frames++;
      if (s.seconds >= 3) {
        onQuality(s.frames / s.seconds);
        s.seconds = 0;
        s.frames = 0;
      }
    }
  });
  return (
    <>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[stars, 3]} />
        </bufferGeometry>
        <pointsMaterial
          transparent
          opacity={0.48}
          size={0.02}
          color="#85bfff"
          depthWrite={false}
        />
      </points>
      <group ref={assembly}>
        <mesh ref={sphere}>
          <sphereGeometry args={[1, 64, 48]} />
          <shaderMaterial
            uniforms={uniforms}
            vertexShader={vertex}
            fragmentShader={fragment}
          />
        </mesh>
        <group ref={halo}>
          <mesh>
            <icosahedronGeometry args={[1.085, 3]} />
            <meshBasicMaterial
              color={tint}
              transparent
              opacity={0.16}
              wireframe
              depthWrite={false}
              blending={T.AdditiveBlending}
            />
          </mesh>
          <points>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                args={[points, 3]}
              />
            </bufferGeometry>
            <pointsMaterial
              color={tint}
              size={0.023}
              transparent
              opacity={0.9}
              blending={T.AdditiveBlending}
              depthWrite={false}
            />
          </points>
          <lineSegments>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[links, 3]} />
            </bufferGeometry>
            <lineBasicMaterial
              color={tint}
              transparent
              opacity={0.28}
              depthWrite={false}
              blending={T.AdditiveBlending}
            />
          </lineSegments>
        </group>
        {[1.84, 2.04, 2.26].map((r, i) => (
          <group key={r} rotation={[0, 0, [0.12, -0.38, 0.65][i], "ZXY"]}>
            <group
              ref={(node) => {
                if (node) rings.current[i] = node;
              }}
              rotation={[0, [0.1, 0.17, 0.32][i], 0]}
            >
              <Orbit
                radius={r}
                variant={i}
                color={i === 2 ? "#367dff" : tint}
              />
            </group>
          </group>
        ))}
      </group>
    </>
  );
}
export default function Scene(props: SceneProps) {
  const [quality, set] = useState(props.quality);
  useEffect(() => set(props.quality), [props.quality]);
  return (
    <Canvas
      data-quality={quality}
      frameloop={props.paused ? "never" : props.still ? "demand" : "always"}
      dpr={[0.8, levels[quality].dpr]}
      camera={{ position: [0, 0, 7.25], fov: 43 }}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
    >
      <Field
        {...props}
        quality={quality}
        onQuality={(fps) => set((q) => adapt(q, fps, props.quality))}
      />
    </Canvas>
  );
}

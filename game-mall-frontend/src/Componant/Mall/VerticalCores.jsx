import { Text } from "@react-three/drei";
import { CORES } from "./mallPlan";

function Elevator({ position }) {
    return (
        <group position={position}>
            {/* Elevator shaft */}
            <mesh position={[0, 2.7, 0]}>
                <boxGeometry args={[2.2, 5.4, 2.2]} />

                <meshStandardMaterial
                    color="#202632"
                    metalness={0.7}
                    roughness={0.3}
                />
            </mesh>

            {/* Glass door */}
            <mesh position={[0, 1.45, 1.13]}>
                <boxGeometry args={[1.4, 2.3, 0.08]} />

                <meshPhysicalMaterial
                    color="#9edfff"
                    transparent
                    opacity={0.35}
                    metalness={0.5}
                    roughness={0.1}
                />
            </mesh>

            {/* Door frame */}
            <mesh position={[-0.75, 1.45, 1.18]}>
                <boxGeometry args={[0.08, 2.4, 0.12]} />

                <meshStandardMaterial
                    color="#737d8a"
                    metalness={0.8}
                    roughness={0.25}
                />
            </mesh>

            <mesh position={[0.75, 1.45, 1.18]}>
                <boxGeometry args={[0.08, 2.4, 0.12]} />

                <meshStandardMaterial
                    color="#737d8a"
                    metalness={0.8}
                    roughness={0.25}
                />
            </mesh>
        </group>
    );
}

function Core({ position, rotation, id }) {
    return (
        <group position={position} rotation={[0, rotation, 0]}>

            {/* Core body */}
            <mesh position={[0, 2.7, 0]}>
                <boxGeometry args={[6, 5.4, 6]} />

                <meshStandardMaterial
                    color="#252b36"
                    roughness={0.5}
                    metalness={0.35}
                />
            </mesh>

            {/* Glass facade */}
            <mesh position={[0, 2.7, 3.05]}>
                <boxGeometry args={[5.2, 4.8, 0.12]} />

                <meshPhysicalMaterial
                    color="#b9e6ff"
                    transparent
                    opacity={0.22}
                    roughness={0.08}
                    metalness={0.35}
                />
            </mesh>

            {/* Elevator */}
            <Elevator position={[0, 0, 2.05]} />

            {/* Core label */}
            <Text
                position={[0, 4.9, 3.14]}
                fontSize={0.48}
                color="white"
                anchorX="center"
                anchorY="middle"
            >
                {id}
            </Text>
        </group>
    );
}

// Upstairs only: on the ground floor the shop ring leaves no room for them.
export default function VerticalCores() {
    return (
        <group>
            {CORES.map((core) => <Core key={core.id} {...core} />)}
        </group>
    );
}

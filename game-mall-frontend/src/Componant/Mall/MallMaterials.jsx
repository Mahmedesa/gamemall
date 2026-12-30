import * as THREE from "three";

export const FLOOR_ORDER = { edge: 1, path: 2, tiles: 3, walk: 4, closed: 5 };

// No "transmission" on glass anywhere in the mall: it makes three.js draw the whole scene twice.
export const mallMaterials = {   
floor: new THREE.MeshStandardMaterial({
    color: "#d8d8dc",
    roughness: 0.22,
    metalness: 0.12,
}),

    floorTile: new THREE.MeshStandardMaterial({
    color: "#eeeeee",
    roughness: 0.20,
    metalness: 0.10,
}),

// floor outside the walking area
floorClosed: new THREE.MeshStandardMaterial({
    color: "#6d7482",
    roughness: 0.6,
    metalness: 0.05,
    side: THREE.DoubleSide,
}),

// the path past the shops
path: new THREE.MeshStandardMaterial({
    color: "#cdb48a",
    roughness: 0.5,
    metalness: 0.05,
}),

pathEdge: new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#38bdf8",
    emissiveIntensity: 1.6,
}),

corridor: new THREE.MeshStandardMaterial({
    color: "#eeeeef",
    roughness: 0.22,
    metalness: 0.12,
}),

    storeBody: new THREE.MeshStandardMaterial({
        color: "#24243a",
        roughness: 0.55,
        metalness: 0.2,
    }),

    storeGlass: new THREE.MeshPhysicalMaterial({
        color: "#8ddcff",
        transparent: true,
        opacity: 0.35,
        roughness: 0.12,
        metalness: 0.45,
    }),

    storeFrame: new THREE.MeshStandardMaterial({
        color: "#17172a",
        roughness: 0.25,
        metalness: 0.8,
    }),

    storeBase: new THREE.MeshStandardMaterial({
        color: "#303047",
        roughness: 0.45,
        metalness: 0.35,
    }),

    atriumFloor: new THREE.MeshStandardMaterial({
    color: "#f1f1f3",
    roughness: 0.20,
    metalness: 0.12,
}),

atriumBorder: new THREE.MeshStandardMaterial({
    color: "#9da3ad",
    roughness: 0.25,
    metalness: 0.30,
}),

    railingMetal: new THREE.MeshStandardMaterial({
        color: "#7d8793",
        roughness: 0.25,
        metalness: 0.75,
    }),

    railingGlass: new THREE.MeshPhysicalMaterial({
        color: "#b9e6ff",
        transparent: true,
        opacity: 0.28,
        roughness: 0.05,
        metalness: 0.15,
    }),

    facadeGlass: new THREE.MeshPhysicalMaterial({
        color: "#9edfff",
        transparent: true,
        opacity: 0.28,
        roughness: 0.08,
        metalness: 0.45,
    }),

    facadeFrame: new THREE.MeshStandardMaterial({
        color: "#4b5563",
        roughness: 0.25,
        metalness: 0.8,
    }),

    darkMetal: new THREE.MeshStandardMaterial({
        color: "#202633",
        roughness: 0.3,
        metalness: 0.7,
    }),

    lightMetal: new THREE.MeshStandardMaterial({
        color: "#c7cbd1",
        roughness: 0.55,
        metalness: 0.15,
    }),
};
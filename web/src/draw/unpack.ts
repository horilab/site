// 누른 GLB를 푼다. 받아 오는 일은 `data`가 하고, 여기는 받은 것에서 이름으로 모양을 찾아 준다.

import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Mesh } from "three/webgpu";

/** 이름으로 모양을 찾는 함수를 돌려준다. 점은 눌린 칸 그대로이고, mm로 푸는 행렬이 `matrixWorld`에 있다 */
export async function unpack(data: ArrayBuffer): Promise<(name: string) => Mesh> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, "");
  gltf.scene.updateMatrixWorld(true);
  const meshes = new Map<string, Mesh>();
  gltf.scene.traverse((node) => {
    // 이름은 노드에 있다. 누르면서 모양이 이름 없는 노드로 갈라져 그 밑에 달리기도 한다
    if (node instanceof Mesh)
      for (const name of [node.parent?.name, node.name]) meshes.set(name ?? "", node);
  });
  return (name) => {
    const mesh = meshes.get(name);
    if (!mesh) throw new Error(`묶음에 ${name}의 모양이 없다`);
    return mesh;
  };
}

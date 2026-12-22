import type { DestinationId, SceneModule } from "../types";
import { RayongScene } from "./rayong";
import { FujiScene } from "./fuji";
import { ParisScene } from "./paris";
import { SydneyScene } from "./sydney";
import { NewYorkScene } from "./newyork";
import { LondonScene } from "./london";
import { DubaiScene } from "./dubai";

export function createSceneRegistry(): Record<DestinationId, SceneModule> {
  return {
    rayong: new RayongScene(),
    fuji: new FujiScene(),
    paris: new ParisScene(),
    sydney: new SydneyScene(),
    newyork: new NewYorkScene(),
    london: new LondonScene(),
    dubai: new DubaiScene()
  };
}

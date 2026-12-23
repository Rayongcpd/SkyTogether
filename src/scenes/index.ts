import type { DestinationId, SceneModule } from "../types";
import { RayongScene } from "./rayong";
import { BangkokScene } from "./bangkok";
import { ChiangMaiScene } from "./chiangmai";
import { FujiScene } from "./fuji";
import { ParisScene } from "./paris";
import { SydneyScene } from "./sydney";
import { NewYorkScene } from "./newyork";
import { LondonScene } from "./london";
import { DubaiScene } from "./dubai";
import { TaipeiScene } from "./taipei";
import { SingaporeScene } from "./singapore";
import { HongKongScene } from "./hongkong";
import { IcelandScene } from "./iceland";

export function createSceneRegistry(): Record<DestinationId, SceneModule> {
  return {
    rayong: new RayongScene(),
    bangkok: new BangkokScene(),
    chiangmai: new ChiangMaiScene(),
    fuji: new FujiScene(),
    paris: new ParisScene(),
    sydney: new SydneyScene(),
    newyork: new NewYorkScene(),
    london: new LondonScene(),
    dubai: new DubaiScene(),
    taipei: new TaipeiScene(),
    singapore: new SingaporeScene(),
    hongkong: new HongKongScene(),
    iceland: new IcelandScene()
  };
}

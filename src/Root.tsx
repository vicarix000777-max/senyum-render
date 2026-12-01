import React from "react";
import { Composition } from "remotion";
import { BridgeShort, BRIDGE_FRAMES } from "./videos/bridge/Bridge";
import { SenyumShort, SENYUM_FRAMES } from "./videos/senyum/Senyum";
import { TestShort, TEST_FRAMES } from "./videos/test/Test";
import { KursiKosong, KURSI_FRAMES } from "./videos/kursi-kosong/KursiKosong";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="BridgeShort"
        component={BridgeShort}
        durationInFrames={BRIDGE_FRAMES}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="SenyumShort"
        component={SenyumShort}
        durationInFrames={SENYUM_FRAMES}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="TestShort"
        component={TestShort}
        durationInFrames={TEST_FRAMES}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="KursiKosong"
        component={KursiKosong}
        durationInFrames={KURSI_FRAMES}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};

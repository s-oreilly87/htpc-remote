import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTree } from "@fortawesome/free-solid-svg-icons";
import { CHRISTMAS_LIGHT_DEVICE } from "@/constants/smartHome";
import ChristmasLightsModal from "@/components/RemotePanels/SmartHome/ChristmasLightsModal";

export default function ChristmasLightsControl() {
  const [isOpen, setIsOpen] = useState(false);

  if (!CHRISTMAS_LIGHT_DEVICE) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open Christmas Lights"
        title="Christmas Lights"
        className="fixed bottom-5 left-1/2 z-[60] flex size-14 -translate-x-1/2 items-center justify-center rounded-full border-2 border-amber-300/80 bg-gradient-to-br from-red-700 to-green-800 text-amber-100 shadow-lg shadow-black/50 transition hover:scale-105 hover:border-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
      >
        <FontAwesomeIcon icon={faTree} className="h-12 w-12" />
        <span className="absolute -right-1 -top-1 text-sm" aria-hidden="true">✨</span>
      </button>
      <ChristmasLightsModal isOpen={isOpen} setIsOpen={setIsOpen} />
    </>
  );
}

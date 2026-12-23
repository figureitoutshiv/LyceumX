import { useState, useSyncExternalStore } from "react";
import loadingVideo from "../assets/lyceumx-loading.mp4";
import loadingPoster from "../assets/lyceumx-loading.webp";

const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToMotionChange(callback: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia(motionQuery).matches;
}

export function LoadingVisual({ label }: { label: string }) {
  const reducedMotion = useSyncExternalStore(
    subscribeToMotionChange,
    prefersReducedMotion,
    () => true,
  );
  const [videoUnavailable, setVideoUnavailable] = useState(false);

  return (
    <div className="loading-visual" role="status" aria-label={label}>
      {reducedMotion || videoUnavailable ? (
        <img src={loadingPoster} alt="" aria-hidden="true" />
      ) : (
        <video
          src={loadingVideo}
          poster={loadingPoster}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          onError={() => setVideoUnavailable(true)}
        />
      )}
    </div>
  );
}

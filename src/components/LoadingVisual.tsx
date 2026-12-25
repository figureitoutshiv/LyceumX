import { useState, useSyncExternalStore } from "react";
import loadingVideo from "../assets/lyceumx-loading.mp4";
import loadingPoster from "../assets/lyceumx-loading.webp";
import lightLoadingVideo from "../assets/lyceumx-loading-light.mp4";
import lightLoadingPoster from "../assets/lyceumx-loading-light.webp";

const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToThemeChange(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function getTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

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
  const theme = useSyncExternalStore(subscribeToThemeChange, getTheme, () => "dark");
  const [videoUnavailable, setVideoUnavailable] = useState(false);
  const video = theme === "light" ? lightLoadingVideo : loadingVideo;
  const poster = theme === "light" ? lightLoadingPoster : loadingPoster;

  return (
    <div
      className="loading-visual"
      data-theme={theme}
      role="status"
      aria-label={label}
    >
      {reducedMotion || videoUnavailable ? (
        <img src={poster} alt="" aria-hidden="true" />
      ) : (
        <video
          key={theme}
          src={video}
          poster={poster}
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

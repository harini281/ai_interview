import { useCallback, useEffect, useRef, useState } from "react";

/** The candidate's camera. The picture is only shown on this page. It is never recorded or sent. */
export function useCamera() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState("");
  const current = useRef<MediaStream | null>(null);
  const request = useRef(0); // changes on every click, so a slow answer cannot turn the camera back on

  const stop = useCallback(() => {
    request.current += 1;
    current.current?.getTracks().forEach((track) => track.stop());
    current.current = null;
    setStream(null);
  }, []);

  const start = useCallback(async () => {
    const mine = ++request.current;
    setError("");
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      });
      if (mine !== request.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      next.getVideoTracks()[0].onended = stop; // for example, the camera was unplugged
      current.current = next;
      setStream(next);
    } catch {
      if (mine === request.current) setError("The camera is not available. You can join without it.");
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { stream, error, start, stop };
}

export type Camera = ReturnType<typeof useCamera>;

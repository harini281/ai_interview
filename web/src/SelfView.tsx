import { useEffect, useRef } from "react";
import Icon from "./Icon";

/** Your own video, mirrored like in other meeting apps. */
export default function SelfView({ stream }: { stream: MediaStream | null }) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  if (!stream) {
    return (
      <div className="camera-off">
        <span className="person"><Icon name="person" /></span>
        Camera is off
      </div>
    );
  }
  return <video ref={video} autoPlay playsInline muted aria-label="Your camera" />;
}

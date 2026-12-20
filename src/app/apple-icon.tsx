import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1f3522",
        }}
      >
        <svg width="124" height="124" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="#f7f8f6" strokeWidth="1.8" />
          <path d="M12 3a9 9 0 0 1 0 18Z" fill="#f7f8f6" />
        </svg>
      </div>
    ),
    size,
  );
}

import { ImageResponse } from "next/og";

export const size = { width: 192, height: 192 };
export const contentType = "image/png";

// The site logo (half-filled circle) on the brand green. Google needs a crawlable
// favicon in a multiple of 48px, so this is served as a 192px PNG.
export default function Icon() {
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
        <svg width="132" height="132" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="#f7f8f6" strokeWidth="1.8" />
          <path d="M12 3a9 9 0 0 1 0 18Z" fill="#f7f8f6" />
        </svg>
      </div>
    ),
    size,
  );
}

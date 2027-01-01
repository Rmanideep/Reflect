import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname.toLowerCase();
  if (path.startsWith("/media/") && path.endsWith(".csv")) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (path.startsWith("/images/oir/")) {
    return new NextResponse("Not found", { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/media/:path*", "/images/oir/:path*"],
};

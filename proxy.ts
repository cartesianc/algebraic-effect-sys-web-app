import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  // Browsers omit Origin on same-origin GETs. Forward the verified page origin
  // for the read-only Workflow routes, which use the same binding as commands.
  const headers = new Headers(request.headers);
  if (
    request.method === "GET" &&
    !headers.has("origin") &&
    headers.get("sec-fetch-site") === "same-origin"
  ) {
    const page = URL.parse(headers.get("referer") ?? "");
    if (
      page &&
      page.protocol === request.nextUrl.protocol &&
      page.host === headers.get("host")
    ) {
      headers.set("origin", page.origin);
      return NextResponse.next({ request: { headers } });
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/v1/console/namespaces",
    "/api/v1/console/namespaces/:namespace/workflow",
  ],
};

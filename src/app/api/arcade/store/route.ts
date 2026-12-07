// ATLAS ARCADE — unified store feed (Steam + PlayStation + Xbox).
// SWR-cached in the lib; this route just serves the current snapshot.

import { getStore } from "@/lib/arcadeStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = await getStore();
  return Response.json(data);
}

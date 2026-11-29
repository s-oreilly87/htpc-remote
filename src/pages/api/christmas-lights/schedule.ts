import type { NextApiRequest, NextApiResponse } from "next";

import {
  getChristmasLightsSchedule,
  startChristmasLightsScheduler,
  updateChristmasLightsSchedule,
} from "@/api-modules/tplink/christmas-lights-scheduler";

type ScheduleResponse =
  | { windows: Awaited<ReturnType<typeof getChristmasLightsSchedule>> }
  | { error: string };

export default async function handleChristmasLightsSchedule(
  req: NextApiRequest,
  res: NextApiResponse<ScheduleResponse>,
) {
  // Also start lazily on the local schedule API. This covers standalone
  // deployments where startup instrumentation may not have run as expected.
  startChristmasLightsScheduler();

  if (req.method === "GET") {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ windows: await getChristmasLightsSchedule() });
    return;
  }

  if (req.method === "PUT") {
    try {
      const windows = await updateChristmasLightsSchedule(req.body?.windows);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ windows });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "Invalid schedule",
      });
    }
    return;
  }

  res.setHeader("Allow", ["GET", "PUT"]);
  res.status(405).json({ error: "Method not allowed" });
}

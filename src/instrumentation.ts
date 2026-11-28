export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startChristmasLightsScheduler } = await import(
      "@/api-modules/tplink/christmas-lights-scheduler"
    );
    startChristmasLightsScheduler();
  }
}

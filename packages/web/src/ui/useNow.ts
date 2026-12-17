import { DateTime } from "effect";
import { useEffect, useState } from "react";

/** The browser's clock, ticking every 30 seconds, so countdowns and "aired" marks move while the page is open. */
export const useNow = () => {
  const [now, setNow] = useState(DateTime.nowUnsafe);
  useEffect(() => {
    const timer = setInterval(() => setNow(DateTime.nowUnsafe()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
};

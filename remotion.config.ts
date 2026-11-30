import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
// No explicit OpenGL renderer: Chrome Headless Shell 158 creates a
// software WebGL context via its automatic fallback (deprecated warning,
// but it works). Explicit "swiftshader" passes --use-gl=swiftshader,
// which Chrome removed, and "angle" also fails context creation here.
// If Chrome ever removes the fallback, revisit Config.setChromeFlags.


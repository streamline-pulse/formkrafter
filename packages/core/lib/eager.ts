// The build of servers, workers and React Native: they check answers in one go, so the parser of
// JavaScript comes with the core. Browsers get index.ts, which loads it when a form needs it.
import { parse } from "acorn";
import { installJsRuntime } from "./services/js-runtime.js";

installJsRuntime(parse);

export * from "./index.js";

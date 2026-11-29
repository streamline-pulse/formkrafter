/**
 * Side-effect entry: installs acorn eagerly so the JavaScript sandbox runs
 * synchronously from the first call — for servers and bundles that load
 * everything up front anyway. Browsers can skip it: the renderers load acorn
 * on demand.
 */
import * as acorn from "acorn";
import { installJsRuntime } from "./services/js_runtime.js";

installJsRuntime(acorn);

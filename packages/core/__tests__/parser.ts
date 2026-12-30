import { parse } from "acorn";
import { installJsRuntime } from "../lib/services/js-runtime";

installJsRuntime(parse);

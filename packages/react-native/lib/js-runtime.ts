/**
 * Metro bundles every module up front, so loading acorn on demand saves
 * nothing here: install it eagerly and keep the sandbox synchronous.
 */
import * as acorn from 'acorn'
import { installJsRuntime } from '@streamline-pulse/formkrafter-core'

installJsRuntime(acorn)

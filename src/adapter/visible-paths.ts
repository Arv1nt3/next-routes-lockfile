import { isRecord } from "../shared/guards.js";
import { setFields } from "../shared/objects.js";

interface Paths {
  readonly original: string | undefined;
  readonly path: string | undefined;
}

const legacyOf = (config: object, own: unknown): object | undefined => {
  const legacy: unknown = Reflect.get(config, "experimental");
  return isRecord(legacy) &&
    typeof own === "string" &&
    legacy["adapterPath"] === own
    ? legacy
    : undefined;
};

const displayLegacy = (
  shown: object,
  { path, original }: Readonly<{ path: unknown; original: string | undefined }>,
): ((modified: boolean) => void) | undefined => {
  const old = legacyOf(shown, path);
  if (old === undefined) {
    return undefined;
  }
  const visible = setFields(old, { adapterPath: original });
  if (visible !== old) {
    setFields(shown, { experimental: visible });
  }
  return (modified: boolean): void => {
    // An in-place change or deletion made by a successful modifier is part
    // of the returned config. The completion hook must see that same choice.
    if (modified && Reflect.get(visible, "adapterPath") !== original) {
      return;
    }
    if (visible === old) {
      setFields(old, { adapterPath: path });
    } else if (Reflect.get(shown, "experimental") === visible) {
      setFields(shown, { experimental: old });
    }
  };
};

/**
 * Shows native adapter fields during a project hook, preserving an intentional
 * change by a modifier and restoring temporary state on failure.
 * @param config - The normalized configuration.
 * @param paths - The target of each adapter phase.
 * @param run - The project hook.
 * @returns The result of that hook.
 */
const showingPath = async <Result>(
  config: object,
  paths: Paths,
  run: (shown: object) => Promise<Result>,
): Promise<Result> => {
  const own: unknown = Reflect.get(config, "adapterPath");
  const shown = setFields(config, { adapterPath: paths.path });
  const restore = displayLegacy(shown, { original: paths.original, path: own });
  let modified = false;
  try {
    const result = await run(shown);
    modified = isRecord(result);
    return result;
  } finally {
    setFields(config, { adapterPath: own });
    restore?.(modified);
  }
};

export { showingPath };
export type { Paths };

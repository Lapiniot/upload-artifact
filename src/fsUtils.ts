import * as glob from "@actions/glob";
import fs from "node:fs/promises";
import path from "node:path";

export async function findMatches(patterns: string, includeHiddenFiles: boolean): Promise<string[]> {
    const globber = await glob.create(patterns, {
        followSymbolicLinks: true,
        implicitDescendants: true,
        omitBrokenSymbolicLinks: true,
        excludeHiddenFiles: !includeHiddenFiles
    });

    return await globber.glob();
}

export async function isDirectory(path: string): Promise<boolean> {
    const stats = await fs.stat(path);
    return stats.isDirectory();
}

export function getCommonDirectory(paths: string[]): string {
    if (!paths?.length) {
        throw new Error("Sequence should contain at least one element.");
    }

    if (paths.length === 1) {
        return path.dirname(paths[0]);
    }

    const map = [] as Array<string>[];
    for (let i = 0; i < paths.length; i++) {
        map.push((path.normalize(paths[i])).split(path.sep));
    }

    for (let offset = 0; offset < map[0].length; offset++) {
        for (let i = 1; i < map.length; i++) {
            if (map[0][offset] !== map[i][offset]) {
                const segments = map[0].slice(0, offset);
                // Check whether original path starts with root "/" directory (resulted in empty string 
                // after split by path separator) and restore this root segment so it will be 
                // preserved after path reconstruction
                if (segments.length > 0 && segments[0] === "") {
                    segments[0] = "/";
                }

                return path.join(...segments);
            }
        }
    }

    return "";
}
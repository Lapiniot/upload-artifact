import artifact, { ArtifactNotFoundError } from "@actions/artifact";
import { debug, getBooleanInput, getInput, info, warning, setFailed, setOutput } from "@actions/core";
import { context } from "@actions/github";
import path from "node:path";
import { findMatches, getCommonDirectory, isDirectory } from "./fsUtils.js";

async function run() {
    try {
        const name = getInput("name");
        const pathPatterns = getInput("path", { required: true });
        const includeHiddenFiles = getBooleanInput("include-hidden-files");
        const archive = getBooleanInput("archive");
        const compressionLevel = parseNumberInRange(getInput("compression-level"), 0, 9, "compression-level");
        const retentionDays = parseInt(getInput("retention-days")) || undefined;
        const overwrite = getBooleanInput("overwrite");
        const ifNoFilesFound = getInput("if-no-files-found") as "warn" | "error" | "ignore";
        const validOptions = ["warn", "error", "ignore"];
        if (!validOptions.includes(ifNoFilesFound)) {
            throw new Error(`Invalid value for 'if-no-files-found', valid options are: ${validOptions.join(", ")}`)
        }

        const candidates = await findMatches(pathPatterns, includeHiddenFiles);
        const filesToUpload: string[] = [];
        for (const candidate of candidates) {
            // Only matching files will be included
            if (!(await isDirectory(candidate))) {
                debug(`Matching '${candidate}' denotes a file, thus it will be included for upload.`);
                filesToUpload.push(candidate);
            } else {
                debug(`Matching '${candidate}' is a directory, thus it will be excluded.`);
            }
        }

        if (filesToUpload.length === 0) {
            switch (ifNoFilesFound) {
                case "warn":
                    warning(`No files were found for: '${pathPatterns}'. No artifacts will be uploaded. `);
                    return;
                case "error":
                    throw new Error(`No files were found for: '${pathPatterns}'. No artifacts will be uploaded.`);
                case "ignore":
                    return;
            }
        } else if (!archive && filesToUpload.length > 1) {
            // Multiple files match globbing pattern and 'archive' option is disabled:
            // upload original uncompressed files one by one.
            const urls = [];
            const ids = [];
            const digests = [];
            for (const filePath of filesToUpload) {
                const name = path.basename(filePath);

                if (overwrite) {
                    await tryDeleteArtifact(name);
                }

                info(`Uploading artifact: ${filePath}`);
                const response = await artifact.uploadArtifact(name, [filePath],
                    path.dirname(filePath), { retentionDays, skipArchive: true });
                const { id, digest } = response;
                const downloadUrl = getArtifactDownloadUrl(id);
                info(`Artifact download url: ${downloadUrl}`);
                urls.push(downloadUrl);
                ids.push(id);
                digests.push(digest);
            }

            setOutput("artifact-ids", ids.join("\n"));
            setOutput("artifact-digests", digests.join("\n"));
            setOutput("artifact-download-urls", urls.join("\n"));
        } else {
            if (overwrite) {
                await tryDeleteArtifact(name);
            }

            info("Uploading artifacts...");
            const response = await artifact.uploadArtifact(name, filesToUpload, getCommonDirectory(filesToUpload),
                { retentionDays, skipArchive: !archive, compressionLevel });
            const { id, digest } = response;
            const downloadUrl = getArtifactDownloadUrl(id);
            info(`Artifact download url: ${downloadUrl}`);
            setOutput("artifact-id", id);
            setOutput("artifact-digest", digest);
            setOutput("artifact-download-url", downloadUrl);
        }
    } catch (error) {
        setFailed((error as Error).message);
    }
}

run();

async function tryDeleteArtifact(name: string) {
    try {
        debug(`Trying to delete artifact '${name}' if exists, before uploading...`);
        const rsp = await artifact.deleteArtifact(name);
        debug(`Deleted existing artifact '${name}' with id '${rsp.id}'.`);
    } catch (error) {
        if (error instanceof ArtifactNotFoundError) {
            debug(`Will not delete '${name}' because it doesn't exist.`);
        } else {
            debug(`Cannot delete artifact '${name}': ${(error as Error).message}`);
        }
    }
}

function parseNumberInRange(str: string, minValue: number, maxValue: number, paramName: string) {
    const value = Number.parseInt(str);
    if (isNaN(value) || value < minValue || value > maxValue) {
        throw new Error(`Invalid value for '${paramName}', should be number within a range [${minValue}..${maxValue}]`);
    }

    return value;
}

function getArtifactDownloadUrl(id: number | undefined): string {
    return `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}/artifacts/${id}`;
}
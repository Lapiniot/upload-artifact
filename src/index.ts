import { getInput, info, setFailed, setOutput } from "@actions/core";
import * as glob from "@actions/glob";
import artifact from "@actions/artifact";
import { context } from "@actions/github";
import * as path from "node:path";

async function run() {
    try {
        const token = process.env.GITHUB_TOKEN!;
        const name = getInput("name") ?? "artifact";
        const pathPatterns = getInput("path", { required: true });
        const retentionDays = Number.parseInt(getInput("retention-days")) || 6;
        const overwrite = getInput("overwrite") ?? "false";
        const includeHiddenFiles = getInput("include-hidden-files") === "true";

        const matches = await findMatchingCandidates(pathPatterns, includeHiddenFiles);

        switch (matches.length) {
            case 0:
                throw `No files were found for: '${pathPatterns}'. No artifacts will be uploaded. `;

            case 1:
                const filePath = matches[0];
                info(`Uploading artifact: ${filePath}`);
                const response = await artifact.uploadArtifact(name, [filePath], path.dirname(filePath), {
                    retentionDays: retentionDays,
                    skipArchive: true
                });
                const { id, digest } = response;
                const downloadUrl = getArtifactDownloadUrl(id);
                info(`Artifact download url: ${downloadUrl}`);
                setOutput("artifact-id", id);
                setOutput("artifact-digest", digest);
                setOutput("artifact-download-url", downloadUrl);
                break;

            default:
                const urls = [];
                for (const filePath of matches) {
                    info(`Uploading artifact: ${filePath}`);
                    const response = await artifact.uploadArtifact(path.basename(filePath), [filePath], path.dirname(filePath), {
                        retentionDays: retentionDays,
                        skipArchive: true
                    });
                    const { id, digest } = response;
                    const downloadUrl = getArtifactDownloadUrl(id);
                    info(`Artifact download url: ${downloadUrl}`);
                    setOutput("artifact-id", id);
                    setOutput("artifact-digest", digest);
                    urls.push(downloadUrl);
                }

                setOutput("artifact-download-urls", urls.join("\n"));
                break;
        }
    } catch (error) {
        setFailed((error as Error).message);
    }
}

run();

function getArtifactDownloadUrl(id: number | undefined): string {
    return `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}/artifacts/${id}`;
}

async function findMatchingCandidates(patterns: string, includeHiddenFiles: boolean) {
    const globber = await glob.create(patterns, {
        followSymbolicLinks: true,
        implicitDescendants: true,
        omitBrokenSymbolicLinks: true,
        excludeHiddenFiles: !includeHiddenFiles
    });

    return await globber.glob();
}
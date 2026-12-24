import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { join, normalize } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { localUrl, playground, verification } from "./playground-targets.mjs";

const dashboard = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
const state = join(dashboard, ".playground");
const projectLabel = "com.supabase.cli.project";
const workdirLabel = "com.supabase.cli.workdir";
const ownerLabel = "io.beathub.playground.owner";
const owner = createHash("sha256").update(dashboard).digest("hex");
const ingestImage = `beathub-playground-ingest:${owner.slice(0, 16)}`;
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^SUPABASE_/i.test(name)),
);
env.SUPABASE_TELEMETRY_DISABLED = "1";

function run(tool, args, options = {}) {
  // Windows npm installs Supabase as a .cmd shim. All arguments below are fixed
  // by the runner, and worktree paths go through cwd, not cmd.exe's parser.
  const shim = process.platform === "win32" && tool === "supabase";
  const result = spawnSync(
    shim ? "cmd.exe" : tool,
    shim ? ["/d", "/c", tool, ...args] : args,
    { encoding: "utf8", env, windowsHide: true, timeout: 300_000, ...options },
  );
  if (result.status !== 0) {
    const detail =
      result.error?.code ?? result.signal ?? `exit ${result.status}`;
    // Only the verifiers opt in. Their messages come from assertions on disposable data.
    const report = options.explain ? `\n${result.stderr.slice(-3000)}` : "";
    throw new Error(
      `${tool} ${args[0]} failed (${detail}). Check the local engine and pinned toolchain.${report}`,
    );
  }
  return result.stdout.trim();
}

const docker = (...args) => run("docker", args);

export function preflight() {
  assert.ok(
    !process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT,
    "Unset DOCKER_HOST and DOCKER_CONTEXT before using the local playground.",
  );
  const endpoint = docker(
    "context",
    "inspect",
    "--format",
    "{{.Endpoints.docker.Host}}",
  );
  assert.match(
    endpoint,
    /^(?:npipe:\/\/\/\/\.\/pipe\/(?:docker_engine|dockerDesktopLinuxEngine)|unix:\/\/\/(?:var\/run\/docker\.sock|run\/user\/\d+\/docker\.sock|Users\/[^/]+\/\.docker\/run\/docker\.sock))$/,
    "Select a local Docker context for the playground.",
  );
  assert.equal(
    docker("info", "--format", "{{.OSType}}"),
    "linux",
    "Start Docker's Linux engine.",
  );
  assert.match(
    run("supabase", ["--version"]),
    /^3\.4\.0$/,
    "Activate the pinned Supabase CLI 3.4.0.",
  );
}

const lines = (output) => output.split(/\r?\n/).filter(Boolean);

async function checkPort(port) {
  // Windows can allow a wildcard bind when a service already owns one address.
  const ipv4 = Object.values(networkInterfaces())
    .flat()
    .filter(({ family }) => family === "IPv4")
    .map(({ address }) => address);
  for (const host of new Set(["127.0.0.1", "0.0.0.0", "::1", "::", ...ipv4])) {
    const server = createServer();
    await new Promise((resolve, reject) => {
      server.once("error", ({ code }) => {
        if (code === "EADDRNOTAVAIL" || code === "EAFNOSUPPORT")
          return resolve();
        reject(
          new Error(
            `Playground port ${port} is unavailable on ${host} (${code}). Free it or stop its owning service.`,
          ),
        );
      });
      server.listen({ port, host, exclusive: true }, () =>
        server.close(resolve),
      );
    });
  }
}

export class Stack {
  constructor(target) {
    assert.ok(
      target === playground || target === verification,
      "Unknown playground target.",
    );
    this.target = target;
    this.directory = join(state, target.id);
    this.marker = `${target.id}-owner`;
  }

  cli(...args) {
    return run("supabase", args, { cwd: this.directory });
  }

  container(service) {
    return `supabase_${service}_${this.target.id}`;
  }

  get ingestContainer() {
    return `beathub-ingest-${this.target.id}`;
  }

  async startIngest() {
    docker("build", "-t", ingestImage, join(dashboard, "ingest"));
    run(
      "docker",
      [
        "run",
        "--detach",
        "--name",
        this.ingestContainer,
        "--network",
        this.container("network"),
        "-p",
        `${this.target === verification ? "127.0.0.1:" : ""}${this.target.ingest}:8080`,
        "--label",
        `${ownerLabel}=${owner}`,
        "--read-only",
        "--tmpfs",
        "/tmp:rw,noexec,nosuid,size=512m,mode=1777",
        "--memory",
        "1536m",
        "--pids-limit",
        "128",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        "--init",
        "-e",
        "SUPABASE_API",
        "-e",
        "INGEST_PUBLIC_KEY",
        "-e",
        "INGEST_SECRET_KEY",
        ingestImage,
      ],
      {
        env: {
          ...env,
          SUPABASE_API: `http://${this.container("kong")}:8000`,
          INGEST_PUBLIC_KEY: this.publishableKey(),
          INGEST_SECRET_KEY: this.secretKey(),
        },
      },
    );
    await this.ready("trusted ingest", async () => {
      const response = await fetch(`${localUrl(this.target.ingest)}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      await response.body?.cancel();
      return response.ok;
    });
  }

  async locked(action) {
    mkdirSync(state, { recursive: true });
    assert.equal(
      realpathSync(state),
      state,
      "Playground state directory must stay in this checkout.",
    );
    const lock = join(state, `${this.target.id}.lock`);
    let fd;
    try {
      fd = openSync(lock, "wx");
    } catch (error) {
      if (error.code === "EEXIST")
        throw new Error(`A playground operation holds ${lock}.`);
      throw error;
    }
    try {
      writeFileSync(fd, String(process.pid));
      return await action();
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  }

  owned() {
    const { id } = this.target;
    const filter = `label=${projectLabel}=${id}`;
    const networks = lines(docker("network", "ls", "--format", "{{.Name}}"));
    const names = lines(docker("ps", "-a", "--format", "{{.Names}}"));
    const hasIngest = names.includes(this.ingestContainer);
    const containers = names.filter(
      (name) => name.startsWith("supabase_") && name.endsWith(`_${id}`),
    );
    const selected = lines(
      docker("ps", "-a", "--filter", filter, "--format", "{{.Names}}"),
    );
    const volumes = lines(
      docker("volume", "ls", "--format", "{{.Name}}"),
    ).filter((name) => name.startsWith("supabase_") && name.endsWith(`_${id}`));
    const selectedVolumes = lines(
      docker("volume", "ls", "--filter", filter, "--format", "{{.Name}}"),
    );
    const selectedNetworks = lines(
      docker("network", "ls", "--filter", filter, "--format", "{{.Name}}"),
    );
    const network = this.container("network");
    const hasMarker = networks.includes(this.marker);
    if (!hasMarker) {
      assert.ok(
        !hasIngest &&
          !containers.length &&
          !selected.length &&
          !volumes.length &&
          !selectedVolumes.length &&
          !selectedNetworks.length &&
          !networks.includes(network),
        `Refusing to use existing Docker resources for ${id} without its ownership marker.`,
      );
      return false;
    }

    const markerOwner = docker(
      "network",
      "inspect",
      "--format",
      `{{index .Labels "${ownerLabel}"}}`,
      this.marker,
    );
    assert.equal(
      markerOwner,
      owner,
      `The ${id} stack belongs to another checkout.`,
    );
    if (hasIngest)
      assert.equal(
        docker(
          "inspect",
          "--format",
          `{{index .Config.Labels "${ownerLabel}"}}`,
          this.ingestContainer,
        ),
        owner,
        "Ingest container belongs to another checkout.",
      );
    assert.deepEqual(
      selected.sort(),
      containers.sort(),
      "Unexpected container ownership.",
    );
    if (selected.length) {
      const directories = lines(
        docker(
          "inspect",
          "--format",
          `{{index .Config.Labels "${workdirLabel}"}}`,
          ...selected,
        ),
      );
      assert.ok(
        directories.length === selected.length &&
          directories.every(
            (path) => path && normalize(path) === this.directory,
          ),
        "A playground container was started outside this checkout's disposable directory.",
      );
    }
    assert.deepEqual(
      selectedVolumes.sort(),
      volumes.sort(),
      "Unexpected volume ownership.",
    );
    assert.deepEqual(
      selectedNetworks,
      networks.includes(network) ? [network] : [],
      "Unexpected playground network ownership.",
    );
    return true;
  }

  async start(testers) {
    if (this.owned())
      throw new Error(
        `${this.target.id} already exists. Use reset or down first.`,
      );
    for (const port of [
      this.target.api,
      this.target.db,
      this.target.shadow,
      this.target.mail,
      this.target.ingest,
    ])
      await checkPort(port);
    assert.ok(
      !existsSync(this.directory),
      "Unexpected playground directory. Inspect it before retrying.",
    );
    docker(
      "network",
      "create",
      "--label",
      `${ownerLabel}=${owner}`,
      this.marker,
    );
    mkdirSync(this.directory);
    const source = join(dashboard, "supabase");
    const destination = join(this.directory, "supabase");
    for (const [folder, extension] of [
      ["migrations", ".sql"],
      ["templates", ".html"],
    ]) {
      mkdirSync(join(destination, folder), { recursive: true });
      for (const entry of readdirSync(join(source, folder), {
        withFileTypes: true,
      })) {
        if (entry.isFile() && entry.name.endsWith(extension))
          copyFileSync(
            join(source, folder, entry.name),
            join(destination, folder, entry.name),
          );
      }
    }
    let config = readFileSync(join(source, "config.toml"), "utf8");
    config = config
      .replace(
        /^project_id = "beathub-m1-local"$/m,
        `project_id = "${this.target.id}"`,
      )
      .replace(/^port = 54621$/m, `port = ${this.target.api}`)
      .replace(/^port = 54622$/m, `port = ${this.target.db}`)
      .replace(/^shadow_port = 54620$/m, `shadow_port = ${this.target.shadow}`)
      .replace(
        /^port = 54624$/m,
        `port = ${this.target.mail}\nsmtp_port = 0\npop3_port = 0`,
      );
    assert.ok(
      config.includes(`project_id = "${this.target.id}"`) &&
        !/5462[0124]/.test(config),
      "The base sandbox config changed. Update the playground port mapping.",
    );
    writeFileSync(join(destination, "config.toml"), config);
    writeFileSync(join(this.directory, "testers"), String(testers));
    console.log(
      `Starting ${this.target.id} and replaying migrations on a new database...`,
    );
    this.cli(
      "start",
      "-x",
      "studio,postgres-meta,edge-runtime,logflare,vector,supavisor,realtime,imgproxy",
    );
    assert.ok(
      this.owned(),
      "Playground Docker ownership check failed after startup.",
    );

    await this.ready("email templates", () =>
      ["confirmation", "magic_link"].every((name) =>
        docker(
          "exec",
          this.container("kong"),
          "wget",
          "-qO-",
          `http://127.0.0.1:8088/email/${name}.html`,
        ).includes("{{ .Token }}"),
      ),
    );
    docker("restart", this.container("auth"));
    const key = this.publishableKey();
    await this.ready("Auth, Storage and Mailpit", async () => {
      const checks = [
        `${localUrl(this.target.api)}/auth/v1/health`,
        `${localUrl(this.target.api)}/storage/v1/status`,
        `${localUrl(this.target.mail)}/api/v1/messages`,
      ];
      const responses = await Promise.all(
        checks.map((url) =>
          fetch(url, {
            headers: { apikey: key },
            signal: AbortSignal.timeout(2000),
          }),
        ),
      );
      await Promise.all(responses.map((response) => response.body?.cancel()));
      return responses.every((response) => response.ok);
    });
    await this.startIngest();
    return key;
  }

  async ready(service, probe) {
    for (let attempt = 0; attempt < 25; attempt++) {
      try {
        if (await probe()) return;
      } catch {
        // Services can refuse connections while starting.
      }
      await setTimeout(500);
    }
    throw new Error(`${service} did not become ready in ${this.target.id}.`);
  }

  testerCount() {
    return Number(readFileSync(join(this.directory, "testers"), "utf8"));
  }

  secretKey() {
    const { SECRET_KEY } = JSON.parse(this.cli("status", "-o", "json"));
    assert.ok(
      SECRET_KEY?.startsWith("sb_secret_"),
      "Disposable secret key unavailable.",
    );
    return SECRET_KEY;
  }

  publishableKey() {
    assert.ok(
      this.owned(),
      `${this.target.id} is down. Run playground up first.`,
    );
    const status = this.cli("status", "-o", "json");
    let API_URL, PUBLISHABLE_KEY;
    try {
      ({ API_URL, PUBLISHABLE_KEY } = JSON.parse(status));
    } catch {
      throw new Error("Could not read local Supabase status.");
    }
    assert.equal(
      new URL(API_URL).port,
      String(this.target.api),
      "Wrong local API port.",
    );
    assert.match(
      new URL(API_URL).hostname,
      /^(127\.0\.0\.1|localhost)$/,
      "Wrong local API host.",
    );
    assert.ok(
      PUBLISHABLE_KEY?.startsWith("sb_publishable_"),
      "Local publishable key unavailable.",
    );
    return PUBLISHABLE_KEY;
  }

  stop() {
    if (!this.owned()) return;
    assert.equal(
      realpathSync(this.directory),
      this.directory,
      "Refusing to remove a playground directory outside this checkout.",
    );
    const containers = lines(docker("ps", "-a", "--format", "{{.Names}}"));
    if (containers.includes(this.ingestContainer)) {
      assert.equal(
        docker(
          "inspect",
          "--format",
          `{{index .Config.Labels "${ownerLabel}"}}`,
          this.ingestContainer,
        ),
        owner,
        "Ingest container belongs to another checkout.",
      );
      docker("rm", "-f", this.ingestContainer);
    }
    this.cli("stop", "--project-id", this.target.id, "--no-backup");
    docker("network", "rm", this.marker);
    assert.ok(!this.owned(), "Some playground Docker resources remain.");
    rmSync(this.directory, { recursive: true });
  }

  runFixture(script, key, testers) {
    assert.ok(
      this.owned(),
      "Playground Docker ownership check failed before running fixtures.",
    );
    return run(
      process.execPath,
      [fileURLToPath(new URL(script, import.meta.url))],
      {
        explain: true,
        env: {
          ...env,
          BEATHUB_LOCAL_STACK: this.target.id,
          BEATHUB_LOCAL_PUBLISHABLE_KEY: key,
          BEATHUB_LOCAL_SECRET_KEY: this.secretKey(),
          BEATHUB_PLAYGROUND_TESTERS: String(testers),
        },
      },
    );
  }
}

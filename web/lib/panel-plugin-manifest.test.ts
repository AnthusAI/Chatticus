import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chatticusSidecarUrlFor, parsePanelPluginManifest, parseRoamStylePanelPluginManifest } from "./panel-plugin-manifest";

const validManifest = {
  id: "kanbus",
  name: "Kanbus",
  icon: "kanban",
  version: "0.1.0",
  entry: "https://plugins.chatticus.app/kanbus/0.1.0/index.js",
  isolation: "inline",
  elements: { panel: "kanbus-panel", card: "kanbus-card" },
  sizes: ["card", "split", "full"],
  handles: ["kanbus.board", "kanbus.issue"],
  permissions: ["workspace.files.read"],
};

function problemsOf(raw: unknown): readonly string[] {
  const result = parsePanelPluginManifest(raw);
  assert.equal(result.ok, false);
  return result.ok ? [] : result.problems;
}

describe("panel plugin manifest", () => {
  it("accepts the manifest from the plugin contract", () => {
    const result = parsePanelPluginManifest(validManifest);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.manifest.elements.card, "kanbus-card");
      assert.deepEqual(result.manifest.handles, ["kanbus.board", "kanbus.issue"]);
    }
  });

  it("defaults optional fields", () => {
    const result = parsePanelPluginManifest({ id: "notes", name: "Notes", version: "1.0.0", elements: { panel: "notes-panel" }, sizes: ["split"] });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.manifest.isolation, "inline");
      assert.equal(result.manifest.entry, null);
      assert.deepEqual(result.manifest.permissions, []);
    }
  });

  it("accepts a same-origin entry path and refuses other entries", () => {
    assert.equal(parsePanelPluginManifest({ ...validManifest, entry: "/plugins/kanbus/index.js" }).ok, true);
    for (const entry of ["http://plugins.example/index.js", "//evil.example/index.js", "/../secret.js", "javascript:alert(1)", "https://user:pass@example.com/x.js", "plugin.js"]) {
      assert.match(problemsOf({ ...validManifest, entry }).join(" "), /entry/, entry);
    }
  });

  it("requires custom element names with a hyphen", () => {
    assert.match(problemsOf({ ...validManifest, elements: { panel: "kanbus" } }).join(" "), /elements\.panel/);
    assert.match(problemsOf({ ...validManifest, elements: { panel: "font-face" } }).join(" "), /elements\.panel/);
  });

  it("requires a card element when the card size is supported", () => {
    assert.match(problemsOf({ ...validManifest, elements: { panel: "kanbus-panel" } }).join(" "), /elements\.card/);
  });

  it("reports every problem at once", () => {
    const problems = problemsOf({ id: "Bad Id", name: "", version: "one", elements: {}, sizes: [], handles: ["Bad"], permissions: ["nodots"] });
    assert.ok(problems.length >= 6, problems.join("\n"));
  });

  it("rejects values that are not objects", () => {
    assert.deepEqual(problemsOf(null), ["The manifest must be a JSON object."]);
    assert.deepEqual(problemsOf([]), ["The manifest must be a JSON object."]);
  });

  describe("Pi Roam style plugin.json", () => {
    const roamPluginJson = {
      $schema: "https://pi.dev/schemas/pi-roam-plugin.schema.json",
      name: "acme.polls",
      version: "0.2.0",
      title: "Polls",
      description: "Polls that agents and people answer together.",
      icon: "how_to_vote",
      requires: ["acme.people"],
      default: "off",
    };
    const chatticusSidecar = {
      entry: "https://plugins.example/polls/0.2.0/index.js",
      elements: { panel: "polls-panel" },
      sizes: ["split", "full"],
      handles: ["acme.polls.poll"],
      permissions: ["workspace.files.read"],
    };

    it("takes identity, title and description from plugin.json and the rest from chatticus.json", () => {
      const result = parseRoamStylePanelPluginManifest(roamPluginJson, chatticusSidecar);
      assert.equal(result.ok, true);
      if (result.ok) {
        assert.equal(result.manifest.id, "acme.polls");
        assert.equal(result.manifest.name, "Polls");
        assert.equal(result.manifest.description, "Polls that agents and people answer together.");
        assert.deepEqual(result.manifest.requires, ["acme.people"]);
        assert.equal(result.manifest.enabledByDefault, false);
        assert.deepEqual(result.manifest.handles, ["acme.polls.poll"]);
      }
    });

    it("refuses a plugin.json without its chatticus.json parts", () => {
      const result = parseRoamStylePanelPluginManifest(roamPluginJson, {});
      assert.equal(result.ok, false);
    });

    it("refuses a default that is neither on nor off", () => {
      assert.match(problemsOf({ ...validManifest, default: "maybe" }).join(" "), /default/);
    });

    it("finds chatticus.json next to plugin.json", () => {
      assert.equal(chatticusSidecarUrlFor("https://plugins.example/polls/plugin.json"), "https://plugins.example/polls/chatticus.json");
      assert.equal(chatticusSidecarUrlFor("https://plugins.example/polls/manifest.json"), null);
    });
  });
});

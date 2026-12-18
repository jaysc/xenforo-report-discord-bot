import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import * as os from "os";
import * as path from "path";
import { ReportRepository } from "../report-repository";
import { Report } from "../report";

const createMockReport = (id: number = 1): Report => ({
  report_id: id,
  report_count: 1,
  last_modified_date: 1234567890,
  first_report_date: 1234567800,
  content_info: {
    message: "Test message",
    node_id: 1,
    node_name: "Test Node",
    post_id: 100,
    thread_id: 50,
    thread_title: "Test Thread",
    user_id: 10,
    username: "TestUser",
    post_date: 1234567800,
  },
  report_comment: [
    {
      report_id: id,
      report_comment_id: 1,
      comment_date: 1234567890,
      message: "Test comment",
      username: "Reporter",
      state: "open",
    },
  ],
  report_url: `https://example.com/forums/reports/${id}`,
  latest_report_comment: {
    report_id: id,
    report_comment_id: 1,
    comment_date: 1234567890,
    message: "Test comment",
    username: "Reporter",
    state: "open",
  },
});

describe("ReportRepository", () => {
  let dir: string;
  let dbPath: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "report-repo-"));
    dbPath = path.join(dir, "reports.json");
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  describe("getReport", () => {
    it("should return null when no reports are stored", async () => {
      const repository = new ReportRepository(dbPath);
      expect(await repository.getReport(999)).toBeNull();
    });
  });

  describe("saveReport / save", () => {
    it("should persist a report across instances", async () => {
      const repository = new ReportRepository(dbPath);
      await repository.saveReport(createMockReport(1));
      await repository.save();

      const reloaded = new ReportRepository(dbPath);
      const stored = await reloaded.getReport(1);
      expect(stored).not.toBeNull();
      expect(stored?.report_id).toBe(1);
    });
  });

  describe("getAllReports", () => {
    it("should return all stored reports", async () => {
      const repository = new ReportRepository(dbPath);
      await repository.saveReport(createMockReport(1));
      await repository.saveReport(createMockReport(2));

      const all = await repository.getAllReports();
      expect(Object.keys(all)).toHaveLength(2);
    });
  });

  describe("updateReportComments", () => {
    it("should replace comments and latest_report_comment", async () => {
      const repository = new ReportRepository(dbPath);
      await repository.saveReport(createMockReport(1));

      const updated = createMockReport(1);
      updated.report_comment = [
        {
          report_id: 1,
          report_comment_id: 2,
          comment_date: 1234567900,
          message: "New comment",
          username: "AnotherUser",
          state: "open",
        },
      ];
      updated.latest_report_comment = updated.report_comment[0];

      await repository.updateReportComments(updated);

      const stored = await repository.getReport(1);
      expect(stored?.report_comment).toHaveLength(1);
      expect(stored?.report_comment[0]?.report_comment_id).toBe(2);
      expect(stored?.latest_report_comment?.report_comment_id).toBe(2);
    });

    it("should clear latest_report_comment when no comments remain", async () => {
      const repository = new ReportRepository(dbPath);
      await repository.saveReport(createMockReport(1));

      const updated = createMockReport(1);
      updated.report_comment = [];
      updated.latest_report_comment = undefined;

      await repository.updateReportComments(updated);

      const stored = await repository.getReport(1);
      expect(stored?.report_comment).toHaveLength(0);
      expect(stored?.latest_report_comment).toBeUndefined();
    });
  });

  describe("markNotified", () => {
    it("should set the notified flag on the stored report", async () => {
      const repository = new ReportRepository(dbPath);
      await repository.saveReport(createMockReport(1));
      await repository.markNotified(1);

      const stored = await repository.getReport(1);
      expect(stored?.notified).toBe(true);
    });
  });

  describe("markNotificationPending", () => {
    it("should set the notified flag to false on the stored report", async () => {
      const repository = new ReportRepository(dbPath);
      await repository.saveReport({ ...createMockReport(1), notified: true });
      await repository.markNotificationPending(1);

      const stored = await repository.getReport(1);
      expect(stored?.notified).toBe(false);
    });
  });

  describe("removeStaleReports", () => {
    it("should remove reports not in activeIds and return the count", async () => {
      const repository = new ReportRepository(dbPath);
      await repository.saveReport(createMockReport(1));
      await repository.saveReport(createMockReport(2));
      await repository.save();

      const deleted = await repository.removeStaleReports(["1"]);
      expect(deleted).toBe(1);
      expect(await repository.getReport(1)).not.toBeNull();
      expect(await repository.getReport(2)).toBeNull();
    });
  });

  describe("corrupt file recovery", () => {
    it("should back up a corrupt database and start fresh", async () => {
      await fs.writeFile(dbPath, "{ not valid json", "utf-8");

      const repository = new ReportRepository(dbPath);
      expect(await repository.getReport(1)).toBeNull();

      const files = await fs.readdir(dir);
      expect(files.some((f) => f.includes(".corrupt-"))).toBe(true);
    });
  });
});

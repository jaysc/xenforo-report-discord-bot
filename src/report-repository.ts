import { promises as fs } from "fs";
import * as path from "path";
import { logger } from "./logger";
import { Report, Reports } from "./report";

/**
 * File-backed store for reports. Replaces node-json-db, which wrote in place
 * with no fsync (a crash or kill mid-write could truncate the file and leave
 * the service silently broken). Here writes are atomic (temp file + rename)
 * and fsync'd, and a corrupt file is backed up and reset rather than thrown.
 */
export class ReportRepository {
  private readonly filename: string;
  private reports: Reports | null = null;

  constructor(dbPath: string = "reports") {
    this.filename = path.extname(dbPath) ? dbPath : `${dbPath}.json`;
  }

  private async load(): Promise<Reports> {
    if (this.reports !== null) {
      return this.reports;
    }

    let raw: string;
    try {
      raw = await fs.readFile(this.filename, "utf-8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        this.reports = {};
        return this.reports;
      }
      throw error;
    }

    try {
      this.reports = JSON.parse(raw) as Reports;
      return this.reports;
    } catch (error) {
      // Corrupt file (e.g. a crash mid-write): back it up and start fresh
      // rather than throwing, so the service recovers on its own.
      const backup = `${this.filename}.corrupt-${Date.now()}`;
      await fs.rename(this.filename, backup).catch(() => undefined);
      logger.error(
        `Detected corrupt reports database; backed up to ${backup} and reset`,
        error
      );
      this.reports = {};
      return this.reports;
    }
  }

  async getReport(reportId: number): Promise<Report | null> {
    const reports = await this.load();
    return reports[reportId.toString()] ?? null;
  }

  async getAllReports(): Promise<Reports> {
    const reports = await this.load();
    return { ...reports };
  }

  async saveReport(report: Report): Promise<void> {
    const reports = await this.load();
    reports[report.report_id.toString()] = report;
  }

  async updateReportComments(report: Report): Promise<void> {
    const reports = await this.load();
    const existing = reports[report.report_id.toString()];
    if (!existing) {
      return;
    }
    existing.report_comment = report.report_comment;
    if (report.latest_report_comment) {
      existing.latest_report_comment = report.latest_report_comment;
    } else {
      delete existing.latest_report_comment;
    }
  }

  async markNotified(reportId: number): Promise<void> {
    const reports = await this.load();
    const existing = reports[reportId.toString()];
    if (existing) {
      existing.notified = true;
    }
  }

  async markNotificationPending(reportId: number): Promise<void> {
    const reports = await this.load();
    const existing = reports[reportId.toString()];
    if (existing) {
      existing.notified = false;
    }
  }

  async removeStaleReports(activeIds: string[]): Promise<number> {
    const reports = await this.load();
    let deletedCount = 0;

    for (const existingId of Object.keys(reports)) {
      if (!activeIds.includes(existingId)) {
        delete reports[existingId];
        deletedCount++;
      }
    }

    if (deletedCount > 0) {
      await this.save();
    }

    return deletedCount;
  }

  async save(): Promise<void> {
    const reports = await this.load();
    await this.writeAtomic(reports);
  }

  private async writeAtomic(reports: Reports): Promise<void> {
    const dir = path.dirname(this.filename);
    await fs.mkdir(dir, { recursive: true });

    const tmp = `${this.filename}.tmp`;
    const fd = await fs.open(tmp, "w");
    try {
      await fd.writeFile(JSON.stringify(reports), "utf-8");
      await fd.sync();
    } finally {
      await fd.close();
    }

    // Atomic on the same filesystem: the previous file remains intact until
    // the rename lands.
    await fs.rename(tmp, this.filename);
    await this.fsyncDir(dir);
  }

  private async fsyncDir(dir: string): Promise<void> {
    try {
      const handle = await fs.open(dir, "r");
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch {
      // Directory fsync is unsupported on some platforms; the file itself is
      // already synced and the rename is atomic within the filesystem.
    }
  }
}

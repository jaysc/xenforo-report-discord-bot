import { JsonDB, Config } from "node-json-db";
import { Report, Reports } from "./report";

export class ReportRepository {
  private readonly db: JsonDB;

  constructor(dbPath: string = "reports") {
    this.db = new JsonDB(new Config(dbPath, false, false, "/"));
  }

  async getReport(reportId: number): Promise<Report | null> {
    try {
      const result = await this.db.getData(`/${reportId}`);
      return result;
    } catch {
      return null;
    }
  }

  async getAllReports(): Promise<Reports> {
    try {
      const result = await this.db.getData("/");
      return result;
    } catch {
      return {};
    }
  }

  async saveReport(report: Report): Promise<void> {
    await this.db.push(`/${report.report_id}`, report);
  }

  async updateReportComments(report: Report): Promise<void> {
    await this.safeDelete(`/${report.report_id}/report_comment`);
    await this.db.push(
      `/${report.report_id}/report_comment`,
      report.report_comment
    );

    await this.safeDelete(`/${report.report_id}/latest_report_comment`);
    if (report.latest_report_comment) {
      await this.db.push(
        `/${report.report_id}/latest_report_comment`,
        report.latest_report_comment
      );
    }
  }

  async removeStaleReports(activeIds: string[]): Promise<number> {
    const existingReports = await this.getAllReports();
    let deletedCount = 0;

    for (const existingId of Object.keys(existingReports)) {
      if (!activeIds.includes(existingId)) {
        await this.db.delete(`/${existingId}`);
        deletedCount++;
      }
    }

    if (deletedCount > 0) {
      await this.save();
    }

    return deletedCount;
  }

  async save(): Promise<void> {
    await this.db.save();
  }

  private async safeDelete(path: string): Promise<void> {
    try {
      await this.db.delete(path);
    } catch {
      // Key may not exist yet
    }
  }
}

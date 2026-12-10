import { ApiClient } from "./api-client";
import { Config } from "./config";
import { mapReport, Report } from "./report";
import { ReportRepository } from "./report-repository";

export interface IDiscordBot {
  /** Returns true when the message was delivered. */
  sendReport(report: Report): Promise<boolean>;
}

export class ReportService {
  private readonly api: ApiClient;
  private readonly repository: ReportRepository;
  private readonly discord: IDiscordBot;
  private readonly reportUrl: string;

  constructor(
    api: ApiClient,
    repository: ReportRepository,
    discord: IDiscordBot,
    config: Config
  ) {
    this.api = api;
    this.repository = repository;
    this.discord = discord;
    this.reportUrl = config.reportUrl;
  }

  /**
   * Process reports from the API.
   * @param notify - If true, send Discord notifications for new reports.
   *                 Set to false during initial load to avoid notification spam.
   */
  async processReports(notify: boolean): Promise<void> {
    const reportApis = await this.api.getReports();

    // A failed fetch is not "no reports": leave stored state untouched.
    if (reportApis === null) {
      console.warn(
        `[${new Date().toISOString()}] Skipping report sync: the reports API could not be read`
      );
      return;
    }

    const activeIds: string[] = [];
    let newReportCount = 0;
    let hasCommentUpdates = false;

    for (const reportApi of reportApis) {
      const report = mapReport(reportApi, this.reportUrl);
      activeIds.push(report.report_id.toString());

      const existingReport = await this.repository.getReport(report.report_id);

      if (!existingReport) {
        await this.repository.saveReport(report);
        newReportCount++;

        if (notify) {
          const sent = await this.discord.sendReport(report);
          if (sent) {
            console.log(
              `[${new Date().toISOString()}] Discord message sent - Report #${report.report_id} reported by ${report.latest_report_comment?.username ?? "unknown"}`
            );
          } else {
            console.error(
              `[${new Date().toISOString()}] Discord notification failed - Report #${report.report_id}`
            );
          }
        }
      } else if (this.hasNewComment(existingReport, report)) {
        await this.repository.updateReportComments(report);
        hasCommentUpdates = true;
      }
    }

    if (newReportCount > 0 || hasCommentUpdates) {
      await this.repository.save();
    }

    if (newReportCount > 0) {
      console.log(`Saved ${newReportCount} new reports`);
    }

    const deletedCount = await this.repository.removeStaleReports(activeIds);
    if (deletedCount > 0) {
      console.log(`Deleted ${deletedCount} stale reports`);
    }
  }

  private hasNewComment(existingReport: Report, newReport: Report): boolean {
    // Compare ids so the first comment on a report (previously none) is stored,
    // and a removed latest comment is detected too.
    return (
      existingReport.latest_report_comment?.report_comment_id !==
      newReport.latest_report_comment?.report_comment_id
    );
  }
}

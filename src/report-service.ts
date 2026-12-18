import { ApiClient } from "./api-client";
import { Config } from "./config";
import { logger } from "./logger";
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
      logger.warn("Skipping report sync: the reports API could not be read");
      return;
    }

    const activeIds: string[] = [];
    let newReportCount = 0;
    let hasCommentUpdates = false;
    let notifiedCount = 0;
    let failedNotificationCount = 0;

    for (const reportApi of reportApis) {
      const report = mapReport(reportApi, this.reportUrl);
      activeIds.push(report.report_id.toString());

      const existingReport = await this.repository.getReport(report.report_id);
      const isNewReport = !existingReport;
      const hasNewComment =
        existingReport !== null && this.hasNewComment(existingReport, report);

      if (isNewReport) {
        // New to the bot. With notifications enabled, persist it as pending
        // (notified=false) so a failed send retries on the next poll; during
        // the initial load (notify=false) mark it handled so pre-existing
        // reports are never re-notified.
        await this.repository.saveReport({ ...report, notified: !notify });
        newReportCount++;
      } else if (hasNewComment) {
        await this.repository.updateReportComments(report);
        hasCommentUpdates = true;
      }

      // A report needs a notification when it is brand new, has a new comment
      // (report update), or a previous delivery attempt failed
      // (notified === false). An update to a report already awaiting a retry
      // only needs one message.
      const pendingRetry = existingReport?.notified === false;
      const needsNotification = isNewReport || hasNewComment || pendingRetry;

      if (notify && needsNotification) {
        const isRetry = pendingRetry;
        const sent = await this.discord.sendReport(report);

        if (sent) {
          await this.repository.markNotified(report.report_id);
          notifiedCount++;
          logger.info(
            `Discord message sent - Report #${report.report_id}` +
              (hasNewComment ? " (update)" : "") +
              (isRetry ? " (retry after earlier failure)" : "")
          );
        } else {
          failedNotificationCount++;
          // New reports are already stored as pending; for an update to an
          // already-notified report, persist the failure so the next poll
          // retries it.
          if (!isNewReport && !pendingRetry) {
            await this.repository.markNotificationPending(report.report_id);
          }
          logger.error(
            `Discord notification failed - Report #${report.report_id}` +
              (hasNewComment ? " (update)" : "") +
              (isRetry ? " (retry)" : "") +
              "; will retry on the next poll"
          );
        }
      }
    }

    if (newReportCount > 0 || hasCommentUpdates || notifiedCount > 0) {
      await this.repository.save();
    }

    const deletedCount = await this.repository.removeStaleReports(activeIds);

    logger.info(
      `Poll complete - reports=${reportApis.length} new=${newReportCount}` +
        ` notified=${notifiedCount} failed=${failedNotificationCount}` +
        ` commentUpdates=${hasCommentUpdates ? 1 : 0} deleted=${deletedCount}`
    );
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

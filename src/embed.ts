import { EmbedBuilder } from "discord.js";
import dayjs from "dayjs";
import { Report } from "./report";

const TITLE_LIMIT = 256;
const DESCRIPTION_LIMIT = 4096;
const FIELD_VALUE_LIMIT = 1024;

const truncate = (value: string, limit: number): string =>
  value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;

/**
 * Build the Discord embed for a report. All user-supplied text is truncated to
 * Discord's limits so an unusually long forum message cannot make the send fail.
 */
export function buildReportEmbed(report: Report): EmbedBuilder {
  const firstReported = dayjs.unix(report.first_report_date);
  const lastModified = dayjs.unix(report.last_modified_date);

  const embed = new EmbedBuilder()
    .setTitle(
      truncate(
        `${report.content_info?.username ?? "Unknown"} - [${report.report_id}]`,
        TITLE_LIMIT
      )
    )
    .addFields(
      { name: "Report date", value: firstReported.format("YYYY-MM-DD") },
      {
        name: "Reported by",
        value: truncate(report.latest_report_comment?.username ?? "Unknown", FIELD_VALUE_LIMIT),
      },
      {
        name: "Thread title",
        value: truncate(
          report.content_info?.thread_title || "No thread title",
          FIELD_VALUE_LIMIT
        ),
      },
      { name: "Report count", value: report.report_count.toString() }
    )
    .setDescription(
      truncate(report.latest_report_comment?.message ?? "No comment", DESCRIPTION_LIMIT)
    )
    .setURL(report.report_url);

  if (lastModified.isValid()) {
    embed.setTimestamp(lastModified.toDate());
  }

  return embed;
}

import { describe, it, expect } from "vitest";
import { buildReportEmbed } from "../embed";
import { Report } from "../report";

const createReport = (overrides: Partial<Report> = {}): Report => ({
  report_id: 1,
  report_count: 3,
  last_modified_date: 1700000000,
  first_report_date: 1699990000,
  content_info: {
    message: "Reported post",
    node_id: 1,
    node_name: "Node",
    post_id: 10,
    thread_id: 20,
    thread_title: "Some thread",
    user_id: 30,
    username: "ThreadAuthor",
    post_date: 1699990000,
  },
  report_comment: [],
  latest_report_comment: {
    report_id: 1,
    report_comment_id: 5,
    comment_date: 1700000000,
    message: "Selling outside the BST forum",
    username: "Reporter",
    state: "open",
  },
  report_url: "https://example.com/forums/reports/1",
  ...overrides,
});

describe("buildReportEmbed", () => {
  it("includes the report details and links to the report", () => {
    const embed = buildReportEmbed(createReport());

    expect(embed.data.title).toBe("ThreadAuthor - [1]");
    expect(embed.data.description).toBe("Selling outside the BST forum");
    expect(embed.data.url).toBe("https://example.com/forums/reports/1");
    const fields = Object.fromEntries(
      (embed.data.fields ?? []).map((field) => [field.name, field.value])
    );
    expect(fields).toMatchObject({
      "Thread title": "Some thread",
      "Report count": "3",
      "Reported by": "Reporter",
    });
  });

  it("truncates an over-long report message to Discord's limit", () => {
    const report = createReport({
      latest_report_comment: {
        report_id: 1,
        report_comment_id: 5,
        comment_date: 1700000000,
        message: "x".repeat(5000),
        username: "Reporter",
        state: "open",
      },
    });

    const description = buildReportEmbed(report).data.description ?? "";

    expect(description).toHaveLength(4096);
    expect(description.endsWith("…")).toBe(true);
  });

  it("truncates an over-long thread title", () => {
    const report = createReport();
    report.content_info.thread_title = "t".repeat(2000);

    const threadField = buildReportEmbed(report).data.fields?.find(
      (field) => field.name === "Thread title"
    );

    expect(threadField?.value).toHaveLength(1024);
  });

  it("timestamps the embed with the last modification", () => {
    const embed = buildReportEmbed(createReport());

    expect(embed.data.timestamp).toBe(
      new Date(1700000000 * 1000).toISOString()
    );
  });

  it("handles a report without comments", () => {
    const embed = buildReportEmbed(
      createReport({ latest_report_comment: undefined })
    );

    const reportedBy = (embed.data.fields ?? []).find(
      (field) => field.name === "Reported by"
    );
    expect(embed.data.description).toBe("No comment");
    expect(reportedBy?.value).toBe("Unknown");
  });
});

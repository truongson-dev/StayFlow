import { describe, expect, it } from 'vitest';
import type { ProcessOverview, ProcessSummary } from '../model/process-map';
import {
  processDuration,
  processOverviewHeadline,
  processStatusLabel,
  processSummaryActivity,
  processSummaryInsight,
} from './process-copy';

const summary = (change: Partial<ProcessSummary> = {}): ProcessSummary => ({
  processId: 'checkin',
  processVersion: 1,
  name: 'Nhận phòng',
  description: null,
  status: 'GREEN',
  attentionCount: 0,
  activeCount: 0,
  ...change,
});
const overview = (change: Partial<ProcessOverview> = {}): ProcessOverview => ({
  total: 2,
  attention: 0,
  healthy: 0,
  unscored: 0,
  unanswered: 0,
  worst: null,
  activeCount: null,
  leading: [],
  ...change,
});

describe('process copy', () => {
  it('labels every DiFlow verdict and an unanswered process', () => {
    expect(processStatusLabel('RED')).toEqual({ key: 'Nghẽn nặng' });
    expect(processStatusLabel('ORANGE')).toEqual({ key: 'Nghẽn' });
    expect(processStatusLabel('YELLOW')).toEqual({ key: 'Chậm' });
    expect(processStatusLabel('GREEN')).toEqual({ key: 'Ổn định' });
    expect(processStatusLabel('INSUFFICIENT_DATA')).toEqual({ key: 'Chưa đủ dữ liệu' });
    expect(processStatusLabel(null)).toEqual({ key: 'Chưa có kết quả' });
  });

  it('explains a summary from its verdict and says nothing of an unread live count', () => {
    expect(processSummaryInsight(summary({ status: null }))).toEqual({ key: 'Phân tích chưa phản hồi' });
    // Without DiFlow in the installation, the silence is permanent and says so.
    expect(processSummaryInsight(summary({ status: null }), false)).toEqual({ key: 'Chưa kết nối phân tích' });
    expect(processSummaryInsight(summary({ status: 'INSUFFICIENT_DATA' }))).toEqual({
      key: 'Chưa đủ lượt để chấm điểm',
    });
    expect(processSummaryInsight(summary())).toEqual({ key: 'Mọi bước đúng nhịp' });
    expect(processSummaryInsight(summary({ status: 'ORANGE', attentionCount: 3 }))).toEqual({
      key: '{0} bước chậm',
      values: [3],
    });
    expect(processSummaryInsight(summary({ status: 'RED', attentionCount: null }))).toEqual({
      key: '{0} bước chậm',
      values: [0],
    });
    expect(processSummaryActivity(summary({ activeCount: 4 }))).toEqual({ key: '{0} đang xử lý', values: [4] });
    expect(processSummaryActivity(summary({ activeCount: null }))).toBeNull();
  });

  it('puts trouble first in the hotel-wide headline', () => {
    expect(processOverviewHeadline(overview({ attention: 1, healthy: 1 }))).toEqual({
      key: '{0} quy trình cần chú ý',
      values: [1],
    });
    expect(processOverviewHeadline(overview({ healthy: 2 }))).toEqual({ key: 'Mọi quy trình đang đúng nhịp' });
    expect(processOverviewHeadline(overview({ healthy: 1, unscored: 1 }))).toEqual({
      key: 'Chưa phát hiện điểm nghẽn',
    });
    expect(processOverviewHeadline(overview({ unscored: 2, unanswered: 2 }))).toEqual({
      key: 'Phân tích chưa phản hồi',
    });
    expect(processOverviewHeadline(overview({ unscored: 2, unanswered: 1 }))).toEqual({
      key: 'Chưa đủ dữ liệu để chấm điểm',
    });
    expect(processOverviewHeadline(overview({ unscored: 2, unanswered: 2 }), false)).toEqual({
      key: 'Chưa kết nối phân tích',
    });
  });

  it('rounds durations to seconds, minutes, or hours and minutes', () => {
    expect(processDuration(59.4)).toEqual({ key: '{0} giây', values: [59] });
    expect(processDuration(59.6)).toEqual({ key: '{0} phút', values: [1] });
    expect(processDuration(3599)).toEqual({ key: '{0} phút', values: [59] });
    expect(processDuration(3600 + 125)).toEqual({ key: '{0} giờ {1} phút', values: [1, 2] });
  });
});

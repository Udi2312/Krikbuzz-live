import { describe, it, expect } from 'vitest';
import {
  computeDelivery,
  formatOvers,
  getCurrentOver,
  calculateRunRate,
  getNextDeliveryPosition,
  isOverLocked,
  getBucketForRuns,
  scorePrediction,
} from '../../src/services/cricket.js';

describe('cricket math', () => {
  it('marks wides and no-balls as illegal and adds extras without advancing overs', () => {
    const wide = computeDelivery({ runsBat: 0, extrasType: 'wide' });
    expect(wide.isLegal).toBe(false);
    expect(wide.extrasRuns).toBe(1);
    expect(wide.totalRuns).toBe(1);

    const noballFour = computeDelivery({ runsBat: 4, extrasType: 'noball' });
    expect(noballFour.isLegal).toBe(false);
    expect(noballFour.extrasRuns).toBe(1);
    expect(noballFour.runsBat).toBe(4);
    expect(noballFour.totalRuns).toBe(5);

    const normalSix = computeDelivery({ runsBat: 6, extrasType: null });
    expect(normalSix.isLegal).toBe(true);
    expect(normalSix.extrasRuns).toBe(0);
    expect(normalSix.totalRuns).toBe(6);
  });

  it('formats overs accurately across legal deliveries', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(13)).toBe('2.1');
    expect(getCurrentOver(0)).toBe(1);
    expect(getCurrentOver(5)).toBe(1);
    expect(getCurrentOver(6)).toBe(2);
  });

  it('keeps ballInOver and overNum unchanged on wides/no-balls', () => {
    expect(getNextDeliveryPosition(0, false)).toEqual({ overNum: 1, ballInOver: 0 });
    expect(getNextDeliveryPosition(0, true)).toEqual({ overNum: 1, ballInOver: 1 });
    expect(getNextDeliveryPosition(5, true)).toEqual({ overNum: 1, ballInOver: 6 });
    expect(getNextDeliveryPosition(6, false)).toEqual({ overNum: 2, ballInOver: 0 });
    expect(getNextDeliveryPosition(6, true)).toEqual({ overNum: 2, ballInOver: 1 });
  });

  it('calculates run rate safely at 0 balls and mid-over', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(5, 0)).toBe(0); // e.g., extras before 1st legal ball
    expect(calculateRunRate(10, 6)).toBe(10);
    expect(calculateRunRate(42, 23)).toBe(10.96);
  });

  it('enforces over lock rules accurately', () => {
    // Before first ball of Over 1: currentStartedOver = 0 -> Over 1 is open
    expect(isOverLocked({ targetInnings: 1, targetOver: 1, currentInnings: 1, currentStartedOver: 0 })).toBe(false);
    // After first ball (even a wide) of Over 1: currentStartedOver = 1 -> Over 1 locked, Over 2 open
    expect(isOverLocked({ targetInnings: 1, targetOver: 1, currentInnings: 1, currentStartedOver: 1 })).toBe(true);
    expect(isOverLocked({ targetInnings: 1, targetOver: 2, currentInnings: 1, currentStartedOver: 1 })).toBe(false);
    // Previous innings always locked
    expect(isOverLocked({ targetInnings: 1, targetOver: 5, currentInnings: 2, currentStartedOver: 0 })).toBe(true);
  });

  it('maps over runs to buckets and scores predictions accurately', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');

    expect(scorePrediction('0-5', 4)).toEqual({ points: 10, actualBucket: '0-5', isCorrect: true });
    expect(scorePrediction('6-10', 10)).toEqual({ points: 10, actualBucket: '6-10', isCorrect: true });
    expect(scorePrediction('11+', 15)).toEqual({ points: 10, actualBucket: '11+', isCorrect: true });

    // Adjacent = 3
    expect(scorePrediction('0-5', 7)).toEqual({ points: 3, actualBucket: '6-10', isCorrect: false });
    expect(scorePrediction('6-10', 3)).toEqual({ points: 3, actualBucket: '0-5', isCorrect: false });
    expect(scorePrediction('6-10', 12)).toEqual({ points: 3, actualBucket: '11+', isCorrect: false });

    // Opposite = 0
    expect(scorePrediction('0-5', 14)).toEqual({ points: 0, actualBucket: '11+', isCorrect: false });
    expect(scorePrediction('11+', 2)).toEqual({ points: 0, actualBucket: '0-5', isCorrect: false });
  });
});

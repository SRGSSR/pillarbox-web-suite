import { afterEach, describe, expect, it, vi } from 'vitest';
import MediaDataComparator from '../src/media-data-comparator.js';

const createEmptyDiff = (overrides = {}) => ({
  metadata: {},
  chapters: { added: [], removed: [], updated: [] },
  intervals: { added: [], removed: [], updated: [] },
  blockedSegments: { added: [], removed: [], updated: [] },
  ...overrides,
});

describe('MediaDataComparator', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('keyOf', () => {
    it('should return the URN for a chapter', () => {
      expect(MediaDataComparator.keyOf.chapters({ urn: 'urn:chapter:1' })).toBe('urn:chapter:1');
    });

    it('should return the URN for a blocked segment', () => {
      expect(MediaDataComparator.keyOf.blockedSegments({ urn: 'urn:segment:1' })).toBe('urn:segment:1');
    });

    it('should return a composite key for an interval', () => {
      expect(MediaDataComparator.keyOf.intervals({
        type: 'OPENING_CREDITS',
        markIn: 1000,
        markOut: 5000,
      })).toBe('OPENING_CREDITS:1000_5000');
    });
  });

  describe('isObjectEqual', () => {
    it('should return true for identical primitives', () => {
      expect(MediaDataComparator.isObjectEqual(1, 1)).toBe(true);
      expect(MediaDataComparator.isObjectEqual('test', 'test')).toBe(true);
      expect(MediaDataComparator.isObjectEqual(true, true)).toBe(true);
      expect(MediaDataComparator.isObjectEqual(null, null)).toBe(true);
      expect(MediaDataComparator.isObjectEqual(undefined, undefined)).toBe(true);
    });

    it('should return true for deeply equal objects and arrays', () => {
      expect(MediaDataComparator.isObjectEqual(
        { a: 1, nested: { b: '2' } },
        { a: 1, nested: { b: '2' } }
      )).toBe(true);
      expect(MediaDataComparator.isObjectEqual([1, { a: 2 }], [1, { a: 2 }])).toBe(true);
    });

    it('should return false for different primitives, objects, or arrays', () => {
      expect(MediaDataComparator.isObjectEqual(1, 2)).toBe(false);
      expect(MediaDataComparator.isObjectEqual(null, undefined)).toBe(false);
      expect(MediaDataComparator.isObjectEqual({ a: 1 }, { a: 2 })).toBe(false);
      expect(MediaDataComparator.isObjectEqual({ a: 1 }, { b: 1 })).toBe(false);
      expect(MediaDataComparator.isObjectEqual([1], [2])).toBe(false);
    });
  });

  describe('mapByKey', () => {
    it('should index items into a Map using the key extractor', () => {
      const items = [
        { id: 'a', val: 1 },
        { id: 'b', val: 2 },
      ];
      const map = MediaDataComparator.mapByKey(items, (item) => item.id);

      expect(map).toBeInstanceOf(Map);
      expect(map.size).toBe(2);
      expect(map.get('a')).toBe(items[0]);
      expect(map.get('b')).toBe(items[1]);
    });

    it('should return an empty Map when called with default arguments', () => {
      const map = MediaDataComparator.mapByKey();

      expect(map).toBeInstanceOf(Map);
      expect(map.size).toBe(0);
    });

    it('should fall back to the default key extractor when getItemId is omitted', () => {
      const item = { id: 'a' };
      const map = MediaDataComparator.mapByKey([item]);

      expect(map.size).toBe(1);
      expect(map.get(undefined)).toBe(item);
    });
  });

  describe('diffTimeIntervals', () => {
    const getKey = (item) => item.id;

    it('should detect added items', () => {
      const prev = [{ id: '1', title: 'Existing' }];
      const next = [
        { id: '1', title: 'Existing' },
        { id: '2', title: 'Added' },
      ];
      const result = MediaDataComparator.diffTimeIntervals(prev, next, getKey);

      expect(result).toEqual({
        added: [{ id: '2', title: 'Added' }],
        removed: [],
        updated: [],
      });
    });

    it('should detect removed items', () => {
      const prev = [
        { id: '1', title: 'Existing' },
        { id: '2', title: 'Removed' },
      ];
      const next = [{ id: '1', title: 'Existing' }];
      const result = MediaDataComparator.diffTimeIntervals(prev, next, getKey);

      expect(result).toEqual({
        added: [],
        removed: [{ id: '2', title: 'Removed' }],
        updated: [],
      });
    });

    it('should detect updated items', () => {
      const prev = [{ id: '1', title: 'Old' }];
      const next = [{ id: '1', title: 'New' }];
      const result = MediaDataComparator.diffTimeIntervals(prev, next, getKey);

      expect(result).toEqual({
        added: [],
        removed: [],
        updated: [{ id: '1', title: 'New' }],
      });
    });

    it('should detect added, removed, and updated items together', () => {
      const prev = [
        { id: '1', title: 'Old 1' },
        { id: '2', title: 'To Remove' },
        { id: '3', title: 'Unchanged' },
      ];
      const next = [
        { id: '1', title: 'New 1' },
        { id: '3', title: 'Unchanged' },
        { id: '4', title: 'Added' },
      ];
      const result = MediaDataComparator.diffTimeIntervals(prev, next, getKey);

      expect(result).toEqual({
        added: [{ id: '4', title: 'Added' }],
        removed: [{ id: '2', title: 'To Remove' }],
        updated: [{ id: '1', title: 'New 1' }],
      });
    });

    it('should return empty arrays when collections are identical', () => {
      const prev = [{ id: '1', name: 'Item' }];
      const next = [{ id: '1', name: 'Item' }];
      const result = MediaDataComparator.diffTimeIntervals(prev, next, getKey);

      expect(result).toEqual({
        added: [],
        removed: [],
        updated: [],
      });
    });

    it('should default missing collections to empty arrays', () => {
      const result = MediaDataComparator.diffTimeIntervals(undefined, undefined, getKey);

      expect(result).toEqual({
        added: [],
        removed: [],
        updated: [],
      });
    });
  });

  describe('diffMetadata', () => {
    it('should return changed and newly added properties', () => {
      const prev = {
        title: 'Old Title',
        description: 'Same Description',
        viewCount: 10,
      };
      const next = {
        title: 'New Title',
        description: 'Same Description',
        viewCount: 20,
        extraProp: 'new',
      };
      const result = MediaDataComparator.diffMetadata(prev, next);

      expect(result).toEqual({
        title: 'New Title',
        viewCount: 20,
        extraProp: 'new',
      });
    });

    it('should ignore id, urn, and collection keys defined in keyOf', () => {
      const prev = {
        id: '123',
        urn: 'urn:123',
        chapters: [{ urn: 'c1' }],
        intervals: [],
        blockedSegments: [],
      };
      const next = {
        id: '999',
        urn: 'urn:999',
        chapters: [{ urn: 'c2' }],
        intervals: [{ type: 'OPENING', markIn: 0, markOut: 10 }],
        blockedSegments: [{ urn: 's1' }],
      };
      const result = MediaDataComparator.diffMetadata(prev, next);

      expect(result).toEqual({});
    });

    it('should detect changes in nested metadata objects', () => {
      const prev = { analyticsData: { channel: 'RTS 1' } };
      const next = { analyticsData: { channel: 'RTS 2' } };
      const result = MediaDataComparator.diffMetadata(prev, next);

      expect(result).toEqual({ analyticsData: { channel: 'RTS 2' } });
    });

    it('should return an empty object when metadata is unchanged', () => {
      const prev = { title: 'Same', live: true };
      const next = { title: 'Same', live: true };

      expect(MediaDataComparator.diffMetadata(prev, next)).toEqual({});
    });
  });

  describe('diff', () => {
    it('should diff metadata, chapters, intervals, and blockedSegments', () => {
      const prev = {
        title: 'Old Title',
        chapters: [{ urn: 'chap:1', name: 'Intro' }],
        intervals: [{ type: 'OPENING', markIn: 0, markOut: 10 }],
        blockedSegments: [{ urn: 'seg:1' }],
      };
      const next = {
        title: 'New Title',
        chapters: [
          { urn: 'chap:1', name: 'Intro Updated' },
          { urn: 'chap:2', name: 'Outro' },
        ],
        intervals: [{ type: 'OPENING', markIn: 0, markOut: 10 }],
        blockedSegments: [],
      };
      const result = MediaDataComparator.diff(prev, next);

      expect(result).toEqual({
        metadata: { title: 'New Title' },
        chapters: {
          added: [{ urn: 'chap:2', name: 'Outro' }],
          removed: [],
          updated: [{ urn: 'chap:1', name: 'Intro Updated' }],
        },
        intervals: {
          added: [],
          removed: [],
          updated: [],
        },
        blockedSegments: {
          added: [],
          removed: [{ urn: 'seg:1' }],
          updated: [],
        },
      });
    });

    it('should delegate to diffMetadata and diffTimeIntervals with the matching keyOf functions', () => {
      const diffMetadataSpy = vi.spyOn(MediaDataComparator, 'diffMetadata');
      const diffTimeIntervalsSpy = vi.spyOn(MediaDataComparator, 'diffTimeIntervals');
      const prev = { chapters: [], intervals: [], blockedSegments: [] };
      const next = { chapters: [], intervals: [], blockedSegments: [] };

      MediaDataComparator.diff(prev, next);

      expect(diffMetadataSpy).toHaveBeenCalledWith(prev, next);
      expect(diffTimeIntervalsSpy).toHaveBeenCalledTimes(3);
      expect(diffTimeIntervalsSpy).toHaveBeenCalledWith(
        prev.chapters,
        next.chapters,
        MediaDataComparator.keyOf.chapters
      );
      expect(diffTimeIntervalsSpy).toHaveBeenCalledWith(
        prev.intervals,
        next.intervals,
        MediaDataComparator.keyOf.intervals
      );
      expect(diffTimeIntervalsSpy).toHaveBeenCalledWith(
        prev.blockedSegments,
        next.blockedSegments,
        MediaDataComparator.keyOf.blockedSegments
      );
    });

    it('should handle media data with missing collections', () => {
      const result = MediaDataComparator.diff({ title: 'Same' }, { title: 'Same' });

      expect(result).toEqual(createEmptyDiff());
    });
  });

  describe('hasChanges', () => {
    it('should return true when metadata has changed', () => {
      const data = createEmptyDiff({ metadata: { title: 'New' } });

      expect(MediaDataComparator.hasChanges(data)).toBe(true);
    });

    it.each([
      ['chapters', 'added', { urn: 'c1' }],
      ['chapters', 'removed', { urn: 'c1' }],
      ['chapters', 'updated', { urn: 'c1' }],
      ['intervals', 'added', { type: 'A', markIn: 0, markOut: 1 }],
      ['intervals', 'removed', { type: 'A', markIn: 0, markOut: 1 }],
      ['intervals', 'updated', { type: 'A', markIn: 0, markOut: 1 }],
      ['blockedSegments', 'added', { urn: 's1' }],
      ['blockedSegments', 'removed', { urn: 's1' }],
      ['blockedSegments', 'updated', { urn: 's1' }],
    ])(
      'should return true when %s has %s items',
      (collection, changeType, item) => {
        const data = createEmptyDiff({
          [collection]: {
            added: [],
            removed: [],
            updated: [],
            [changeType]: [item],
          },
        });

        expect(MediaDataComparator.hasChanges(data)).toBe(true);
      }
    );

    it('should return false when there are no changes', () => {
      expect(MediaDataComparator.hasChanges(createEmptyDiff())).toBe(false);
    });
  });
});

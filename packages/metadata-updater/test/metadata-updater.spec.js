import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pillarbox, { SrgSsr } from '@srgssr/pillarbox-web';
import MetadataUpdater from '../src/metadata-updater.js';
import MediaDataComparator from '../src/media-data-comparator.js';
import { version } from '../package.json';

window.HTMLMediaElement.prototype.load = () => { };

describe('MetadataUpdater', () => {
  let player;

  beforeEach(() => {
    const videoEl = document.createElement('video');

    document.body.appendChild(videoEl);
    player = pillarbox(videoEl, {
      metadataUpdater: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    player.dispose();
    vi.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should be registered and attached to the player', () => {
      expect(pillarbox.getComponent('MetadataUpdater')).toBe(MetadataUpdater);
      expect(player.metadataUpdater).toBeInstanceOf(MetadataUpdater);
    });

    it('should initialize with default options and state', () => {
      const updater = player.metadataUpdater;

      expect(updater.options().pollingInterval).toBe(30_000);
      expect(updater.options().createEl).toBe(false);
      expect(updater.intervalId).toBeNull();
      expect(updater.isPolling).toBe(false);
    });

    it('should merge custom options with defaults', () => {
      const customUpdater = new MetadataUpdater(player, {
        pollingInterval: 5_000,
      });

      expect(customUpdater.options().pollingInterval).toBe(5_000);
      expect(customUpdater.options().createEl).toBe(false);

      customUpdater.dispose();
    });
  });

  describe('startPolling', () => {
    it('should not start polling if mediaData is missing', () => {
      player.currentSource = () => ({});

      const updater = player.metadataUpdater;

      updater.startPolling();

      expect(updater.isPolling).toBe(false);
      expect(updater.intervalId).toBeNull();
    });

    it('should not start polling if media is not live', () => {
      player.currentSource = () => ({
        mediaData: {
          urn: 'urn:rts:video:123',
          live: false,
        },
      });
      player.liveTracker.isLive = () => false;

      const updater = player.metadataUpdater;

      updater.startPolling();

      expect(updater.isPolling).toBe(false);
      expect(updater.intervalId).toBeNull();
    });

    it('should start polling when mediaData.live is true', () => {
      vi.useFakeTimers();

      const mediaData = { urn: 'urn:rts:video:123', live: true };
      const updater = player.metadataUpdater;
      const updateSpy = vi.spyOn(updater, 'update').mockResolvedValue();

      player.currentSource = () => ({ mediaData });

      updater.startPolling();

      expect(updater.isPolling).toBe(true);
      expect(updater.intervalId).not.toBeNull();

      vi.advanceTimersByTime(30_000);
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(updateSpy).toHaveBeenCalledWith(mediaData);
    });

    it('should start polling when liveTracker.isLive() is true', () => {
      const mediaData = { urn: 'urn:rts:video:123', live: false };

      player.currentSource = () => ({ mediaData });
      player.liveTracker.isLive = () => true;

      const updater = player.metadataUpdater;

      updater.startPolling();

      expect(updater.isPolling).toBe(true);
      expect(updater.intervalId).not.toBeNull();
    });

    it('should stop existing polling before starting a new one', () => {
      const mediaData = { urn: 'urn:rts:video:123', live: true };

      player.currentSource = () => ({ mediaData });

      const updater = player.metadataUpdater;
      const stopSpy = vi.spyOn(updater, 'stopPolling');

      updater.startPolling();
      const firstIntervalId = updater.intervalId;

      updater.startPolling();

      expect(stopSpy).toHaveBeenCalledTimes(2);
      expect(updater.intervalId).not.toBe(firstIntervalId);
    });

    it('should fall back to default pollingInterval when configured interval is falsy', () => {
      vi.useFakeTimers();

      const customUpdater = new MetadataUpdater(player, { pollingInterval: 0 });
      const mediaData = { urn: 'urn:rts:video:123', live: true };
      const updateSpy = vi.spyOn(customUpdater, 'update').mockResolvedValue();

      player.currentSource = () => ({ mediaData });

      customUpdater.startPolling();

      vi.advanceTimersByTime(29_999);
      expect(updateSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(updateSpy).toHaveBeenCalledTimes(1);

      customUpdater.dispose();
    });
  });

  describe('stopPolling', () => {
    it('should clear the interval and reset polling state', () => {
      const updater = player.metadataUpdater;
      const clearIntervalSpy = vi.spyOn(updater, 'clearInterval');

      updater.isPolling = true;
      updater.intervalId = 42;

      updater.stopPolling();

      expect(clearIntervalSpy).toHaveBeenCalledWith(42);
      expect(updater.isPolling).toBe(false);
      expect(updater.intervalId).toBeNull();
    });

    it('should do nothing when intervalId is null', () => {
      const updater = player.metadataUpdater;
      const clearIntervalSpy = vi.spyOn(updater, 'clearInterval');

      updater.isPolling = true;
      updater.intervalId = null;

      updater.stopPolling();

      expect(clearIntervalSpy).not.toHaveBeenCalled();
      expect(updater.isPolling).toBe(false);
    });
  });

  describe('fetchMetadata', () => {
    it('should fetch and return composed mediaData with filtered chapters for video media', async() => {
      const mockDataProvider = vi.fn().mockResolvedValue({
        chapterUrn: 'urn:main:69',
        chapterList: [
          {
            urn: 'urn:main:69',
            mediaType: 'VIDEO',
            type: 'SCHEDULED_LIVESTREAM',
            resourceList: [{ url: 'https://pyby.example.com/jour-de-badminton.m3u8' }],
          },
          {
            urn: 'urn:chap:420',
            fullLengthUrn: 'urn:main:69',
            mediaType: 'VIDEO',
          },
          {
            urn: 'urn:chapOther',
            fullLengthUrn: 'urn:other',
            mediaType: 'VIDEO',
          },
          {
            urn: 'urn:chapAudio',
            fullLengthUrn: 'urn:main:69',
            mediaType: 'AUDIO',
          },
        ],
      });

      player.options = () => ({
        srgOptions: {
          dataProvider: mockDataProvider,
        },
      });

      const updater = player.metadataUpdater;
      const result = await updater.fetchMetadata('urn:main:69');

      expect(mockDataProvider).toHaveBeenCalledWith('urn:main:69');
      expect(result.urn).toBe('urn:main:69');
      expect(result.chapters).toHaveLength(1);
      expect(result.chapters[0].urn).toBe('urn:chap:420');
    });

    it('should return empty chapters for LIVESTREAM media', async() => {
      const mockDataProvider = vi.fn().mockResolvedValue({
        chapterUrn: 'urn:live:main',
        chapterList: [
          {
            urn: 'urn:live:main',
            mediaType: 'VIDEO',
            type: 'LIVESTREAM',
            resourceList: [{ url: 'https://example.com/live.m3u8' }],
          },
          {
            urn: 'urn:live:chap1',
            fullLengthUrn: 'urn:live:main',
            mediaType: 'VIDEO',
          },
        ],
      });

      player.options = () => ({
        srgOptions: {
          dataProvider: mockDataProvider,
        },
      });

      const updater = player.metadataUpdater;
      const result = await updater.fetchMetadata('urn:live:main');

      expect(result.chapters).toEqual([]);
    });

    it('should return undefined and log debug message when dataProvider fails', async() => {
      const error = new Error('Network error');
      const debugSpy = vi.spyOn(pillarbox.log, 'debug').mockImplementation(() => { });

      player.options = () => ({
        srgOptions: {
          dataProvider: vi.fn().mockRejectedValue(error),
        },
      });

      const updater = player.metadataUpdater;
      const result = await updater.fetchMetadata('urn:test');

      expect(result).toBeUndefined();
      expect(debugSpy).toHaveBeenCalledWith('MetadataUpdater', 'request failed', error);
    });
  });

  describe('update', () => {
    it('should do nothing if mediaData is falsy', async() => {
      const updater = player.metadataUpdater;
      const fetchSpy = vi.spyOn(updater, 'fetchMetadata');

      await updater.update(null);
      await updater.update(undefined);

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should do nothing if no changes are detected', async() => {
      const updater = player.metadataUpdater;
      const mediaData = {
        urn: 'urn:main:69',
        title: 'Title',
        dvr: false,
        chapters: [],
        intervals: [],
        blockedSegments: [],
      };
      const refreshMetadataSpy = vi.spyOn(updater, 'refreshMetadata');
      const refreshIntervalsSpy = vi.spyOn(updater, 'refreshIntervals');
      const stopPollingSpy = vi.spyOn(updater, 'stopPolling');

      vi.spyOn(updater, 'fetchMetadata').mockResolvedValue({ ...mediaData });

      await updater.update(mediaData);

      expect(refreshMetadataSpy).not.toHaveBeenCalled();
      expect(refreshIntervalsSpy).not.toHaveBeenCalled();
      expect(stopPollingSpy).not.toHaveBeenCalled();
    });

    it('should update metadata and intervals when changes are detected', async() => {
      const updater = player.metadataUpdater;
      const mediaData = {
        urn: 'urn:main:69',
        title: 'Old Title',
        dvr: true,
        chapters: [],
        intervals: [],
        blockedSegments: [],
      };
      const fetchedMediaData = {
        urn: 'urn:main:69',
        title: 'New Title',
        dvr: true,
        chapters: [{ urn: 'urn:chap:420' }],
        intervals: [],
        blockedSegments: [],
      };
      const refreshMetadataSpy = vi.spyOn(updater, 'refreshMetadata').mockImplementation(() => { });
      const refreshIntervalsSpy = vi.spyOn(updater, 'refreshIntervals').mockImplementation(() => { });

      vi.spyOn(updater, 'fetchMetadata').mockResolvedValue(fetchedMediaData);

      await updater.update(mediaData);

      const expectedDiff = MediaDataComparator.diff(mediaData, fetchedMediaData);

      expect(refreshMetadataSpy).toHaveBeenCalledWith(expectedDiff, mediaData);
      expect(refreshIntervalsSpy).toHaveBeenCalledWith(expectedDiff, mediaData);
    });

    it('should stop polling if fetched media is not DVR', async() => {
      const updater = player.metadataUpdater;
      const mediaData = {
        urn: 'urn:main:69',
        title: 'Initial title',
        dvr: true,
        chapters: [],
        intervals: [],
        blockedSegments: [],
      };
      const fetchedMediaData = {
        ...mediaData,
        title: 'Updated title',
        dvr: false,
      };
      const stopPollingSpy = vi.spyOn(updater, 'stopPolling');

      vi.spyOn(updater, 'fetchMetadata').mockResolvedValue(fetchedMediaData);
      vi.spyOn(updater, 'refreshMetadata').mockImplementation(() => { });
      vi.spyOn(updater, 'refreshIntervals').mockImplementation(() => { });

      await updater.update(mediaData);

      expect(stopPollingSpy).toHaveBeenCalledTimes(1);
    });

    it('should continue polling if fetched media is DVR', async() => {
      const updater = player.metadataUpdater;
      const mediaData = {
        urn: 'urn:main:69',
        title: 'Initial title',
        dvr: true,
        chapters: [],
        intervals: [],
        blockedSegments: [],
      };
      const fetchedMediaData = {
        ...mediaData,
        title: 'Updated title',
        dvr: true,
      };
      const stopPollingSpy = vi.spyOn(updater, 'stopPolling');

      vi.spyOn(updater, 'fetchMetadata').mockResolvedValue(fetchedMediaData);
      vi.spyOn(updater, 'refreshMetadata').mockImplementation(() => { });
      vi.spyOn(updater, 'refreshIntervals').mockImplementation(() => { });

      await updater.update(mediaData);

      expect(stopPollingSpy).not.toHaveBeenCalled();
    });

    it('should log a warning if an error occurs during update', async() => {
      const updater = player.metadataUpdater;
      const error = new Error('Diff failure');
      const warnSpy = vi.spyOn(pillarbox.log, 'warn').mockImplementation(() => { });

      vi.spyOn(updater, 'fetchMetadata').mockRejectedValue(error);

      await updater.update({ urn: 'urn:main:69' });

      expect(warnSpy).toHaveBeenCalledWith(
        'MetadataUpdater',
        'Failed to poll metadata updates:',
        error
      );
    });
  });

  describe('notifyMetadataUpdate', () => {
    it('should trigger srgssr/metadata-update event when intervals have changes', () => {
      const updater = player.metadataUpdater;
      const eventSpy = vi.fn();
      const intervals = {
        added: [{ urn: 'urn:chap:420' }],
        removed: [],
        updated: [],
      };

      player.on('srgssr/metadata-update', (e) => eventSpy(e.data));

      updater.notifyMetadataUpdate('chapters', intervals);

      expect(eventSpy).toHaveBeenCalledWith({
        chapters: intervals,
      });
    });

    it('should not trigger event when interval changes are empty', () => {
      const updater = player.metadataUpdater;
      const eventSpy = vi.fn();

      player.on('srgssr/metadata-update', eventSpy);

      updater.notifyMetadataUpdate('chapters', {
        added: [],
        removed: [],
        updated: [],
      });

      expect(eventSpy).not.toHaveBeenCalled();
    });
  });

  describe('refreshMetadata', () => {
    it('should assign updated metadata and trigger srgssr/metadata-update event', () => {
      const updater = player.metadataUpdater;
      const mediaData = { title: 'Old Title' };
      const eventSpy = vi.fn();

      player.on('srgssr/metadata-update', (e) => eventSpy(e.data));

      updater.refreshMetadata({ metadata: { title: 'New Title' } }, mediaData);

      expect(mediaData.title).toBe('New Title');
      expect(eventSpy).toHaveBeenCalledWith({
        metadata: { title: 'New Title' },
      });
    });

    it('should not mutate mediaData or trigger event when metadata is empty', () => {
      const updater = player.metadataUpdater;
      const mediaData = { title: 'Old Title' };
      const eventSpy = vi.fn();

      player.on('srgssr/metadata-update', eventSpy);

      updater.refreshMetadata({ metadata: {} }, mediaData);

      expect(mediaData.title).toBe('Old Title');
      expect(eventSpy).not.toHaveBeenCalled();
    });
  });

  describe('refreshIntervals', () => {
    it('should delegate to static interval handlers and notify for each present property', () => {
      const updater = player.metadataUpdater;
      const mockTrack = {
        cues: { getCueById: vi.fn() },
        removeCue: vi.fn(),
        addCue: vi.fn(),
      };
      const mediaData = {
        chapters: [],
        intervals: [],
        blockedSegments: [],
      };
      const data = {
        chapters: { added: [{ urn: 'urn:c1' }], removed: [], updated: [] },
        intervals: { added: [], removed: [], updated: [] },
        blockedSegments: { added: [{ urn: 'urn:s1' }], removed: [], updated: [] },
      };
      const addSpy = vi.spyOn(MetadataUpdater, 'addIntervals').mockImplementation(() => { });
      const updateSpy = vi.spyOn(MetadataUpdater, 'updateIntervals').mockImplementation(() => { });
      const removeSpy = vi.spyOn(MetadataUpdater, 'removeIntervals').mockImplementation(() => { });
      const notifySpy = vi.spyOn(updater, 'notifyMetadataUpdate').mockImplementation(() => { });

      vi.spyOn(player.textTracks(), 'getTrackById').mockReturnValue(mockTrack);

      updater.refreshIntervals(data, mediaData);

      expect(addSpy).toHaveBeenCalledTimes(3);
      expect(updateSpy).toHaveBeenCalledTimes(3);
      expect(removeSpy).toHaveBeenCalledTimes(3);
      expect(notifySpy).toHaveBeenCalledTimes(3);
      expect(notifySpy).toHaveBeenCalledWith('chapters', data.chapters);
      expect(notifySpy).toHaveBeenCalledWith('intervals', data.intervals);
      expect(notifySpy).toHaveBeenCalledWith('blockedSegments', data.blockedSegments);
    });

    it('should skip properties that are absent from diff data', () => {
      const updater = player.metadataUpdater;
      const addSpy = vi.spyOn(MetadataUpdater, 'addIntervals').mockImplementation(() => { });
      const notifySpy = vi.spyOn(updater, 'notifyMetadataUpdate').mockImplementation(() => { });

      updater.refreshIntervals({}, { chapters: [], intervals: [], blockedSegments: [] });

      expect(addSpy).not.toHaveBeenCalled();
      expect(notifySpy).not.toHaveBeenCalled();
    });
  });

  describe('addIntervals', () => {
    it('should add intervals to collection and create track cues', () => {
      const intervals = { added: [{ urn: 'urn:1' }, { urn: 'urn:2' }] };
      const mediaDataIntervals = [];
      const track = { id: 'test-track' };
      const addCueSpy = vi.spyOn(SrgSsr, 'addTextTrackCue').mockImplementation(() => { });

      MetadataUpdater.addIntervals({ intervals, mediaDataIntervals, track });

      expect(mediaDataIntervals).toEqual([{ urn: 'urn:1' }, { urn: 'urn:2' }]);
      expect(addCueSpy).toHaveBeenCalledTimes(2);
      expect(addCueSpy).toHaveBeenNthCalledWith(1, track, { urn: 'urn:1' });
      expect(addCueSpy).toHaveBeenNthCalledWith(2, track, { urn: 'urn:2' });
    });
  });

  describe('updateIntervals', () => {
    it('should update matching interval and replace the cue on the track', () => {
      const intervals = { updated: [{ urn: 'urn:1', title: 'New Title' }] };
      const mediaDataIntervals = [{ urn: 'urn:1', title: 'Old Title' }];
      const existingCue = { id: 'urn:1', text: 'Old Title' };
      const track = {
        cues: {
          getCueById: vi.fn((id) => (id === 'urn:1' ? existingCue : null)),
        },
        removeCue: vi.fn(),
      };
      const addCueSpy = vi.spyOn(SrgSsr, 'addTextTrackCue').mockImplementation(() => { });
      const getIdFunc = (item) => item.urn;

      MetadataUpdater.updateIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc,
      });

      expect(mediaDataIntervals[0]).toEqual({ urn: 'urn:1', title: 'New Title' });
      expect(track.removeCue).toHaveBeenCalledWith(existingCue);
      expect(addCueSpy).toHaveBeenCalledWith(track, { urn: 'urn:1', title: 'New Title' });
    });

    it('should do nothing if updated item is not found in mediaDataIntervals', () => {
      const intervals = { updated: [{ urn: 'urn:notfound' }] };
      const mediaDataIntervals = [{ urn: 'urn:1' }];
      const track = {
        cues: { getCueById: vi.fn() },
        removeCue: vi.fn(),
      };
      const getIdFunc = (item) => item.urn;

      MetadataUpdater.updateIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc,
      });

      expect(mediaDataIntervals).toEqual([{ urn: 'urn:1' }]);
      expect(track.cues.getCueById).not.toHaveBeenCalled();
    });

    it('should update mediaData even if cue is not found on track', () => {
      const intervals = { updated: [{ urn: 'urn:1', title: 'Updated' }] };
      const mediaDataIntervals = [{ urn: 'urn:1', title: 'Original' }];
      const track = {
        cues: { getCueById: vi.fn(() => null) },
        removeCue: vi.fn(),
      };
      const getIdFunc = (item) => item.urn;

      MetadataUpdater.updateIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc,
      });

      expect(mediaDataIntervals[0].title).toBe('Updated');
      expect(track.removeCue).not.toHaveBeenCalled();
    });
  });

  describe('removeIntervals', () => {
    it('should remove matching interval from collection and remove cue from track', () => {
      const intervals = { removed: [{ urn: 'urn:1' }] };
      const mediaDataIntervals = [{ urn: 'urn:1' }, { urn: 'urn:2' }];
      const existingCue = { id: 'urn:1' };
      const track = {
        cues: {
          getCueById: vi.fn((id) => (id === 'urn:1' ? existingCue : null)),
        },
        removeCue: vi.fn(),
      };
      const getIdFunc = (item) => item.urn;

      MetadataUpdater.removeIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc,
      });

      expect(mediaDataIntervals).toEqual([{ urn: 'urn:2' }]);
      expect(track.removeCue).toHaveBeenCalledWith(existingCue);
    });

    it('should do nothing if removed item is not in mediaDataIntervals', () => {
      const intervals = { removed: [{ urn: 'urn:notfound' }] };
      const mediaDataIntervals = [{ urn: 'urn:1' }];
      const track = {
        cues: { getCueById: vi.fn() },
        removeCue: vi.fn(),
      };
      const getIdFunc = (item) => item.urn;

      MetadataUpdater.removeIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc,
      });

      expect(mediaDataIntervals).toHaveLength(1);
      expect(track.cues.getCueById).not.toHaveBeenCalled();
    });

    it('should remove item from mediaData even if cue is not found on track', () => {
      const intervals = { removed: [{ urn: 'urn:1' }] };
      const mediaDataIntervals = [{ urn: 'urn:1' }, { urn: 'urn:2' }];
      const track = {
        cues: { getCueById: vi.fn(() => null) },
        removeCue: vi.fn(),
      };
      const getIdFunc = (item) => item.urn;

      MetadataUpdater.removeIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc,
      });

      expect(mediaDataIntervals).toEqual([{ urn: 'urn:2' }]);
      expect(track.removeCue).not.toHaveBeenCalled();
    });
  });

  describe('dispose', () => {
    it('should stop polling and remove player event listeners', () => {
      const updater = player.metadataUpdater;
      const stopSpy = vi.spyOn(updater, 'stopPolling');
      const offSpy = vi.spyOn(updater, 'off');

      updater.dispose();

      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(offSpy).toHaveBeenCalledWith(player, 'loadeddata', updater.startPolling);
      expect(offSpy).toHaveBeenCalledWith(
        player,
        ['ended', 'dispose', 'playerreset', 'error'],
        updater.stopPolling
      );
    });
  });

  describe('VERSION', () => {
    it('should return the correct version', () => {
      expect(MetadataUpdater.VERSION).toBe(version);
    });
  });

  describe('polling lifecycle', () => {
    it('should start polling on loadeddata, apply periodic updates, and stop when DVR ends', async() => {
      vi.useFakeTimers();

      const mockDataProvider = vi.fn()
        .mockResolvedValueOnce({
          chapterUrn: 'urn:main:69',
          chapterList: [
            {
              urn: 'urn:main:69',
              title: 'Live Title',
              mediaType: 'VIDEO',
              type: 'SCHEDULED_LIVESTREAM',
              resourceList: [{ url: 'https://pyby.example.com/jour-de-badminton.m3u8', dvr: true }],
            },
            {
              urn: 'urn:chap:420',
              fullLengthUrn: 'urn:main:69',
              mediaType: 'VIDEO',
            },
          ],
        })
        .mockResolvedValueOnce({
          chapterUrn: 'urn:main:69',
          chapterList: [
            {
              urn: 'urn:main:69',
              title: 'VOD Title',
              mediaType: 'VIDEO',
              type: 'EPISODE',
              resourceList: [{ url: 'https://pyby.example.com/jour-de-badminton.m3u8', dvr: false }],
              segmentList: [{ urn: 'urn:seg1', blockReason: 'LEGAL' }],
              timeIntervalList: [{ type: 'OPENING_CREDITS', markIn: 0, markOut: 1000 }],
            },
            {
              urn: 'urn:chap:420',
              fullLengthUrn: 'urn:main:69',
              mediaType: 'VIDEO',
            },
          ],
        });

      player.options = () => ({
        srgOptions: {
          dataProvider: mockDataProvider,
        },
      });

      const currentMediaData = {
        urn: 'urn:main:69',
        title: 'Initial Title',
        live: true,
        dvr: true,
        chapters: [],
        intervals: [],
        blockedSegments: [],
      };

      player.currentSource = () => ({
        mediaData: currentMediaData,
      });

      const mockTrack = {
        cues: { getCueById: vi.fn() },
        removeCue: vi.fn(),
        addCue: vi.fn(),
      };

      vi.spyOn(player.textTracks(), 'getTrackById').mockReturnValue(mockTrack);

      const eventSpy = vi.fn();

      player.on('srgssr/metadata-update', (e) => eventSpy(e.data));

      const updater = player.metadataUpdater;

      player.trigger('loadeddata');

      expect(updater.isPolling).toBe(true);
      expect(updater.intervalId).not.toBeNull();

      await vi.advanceTimersByTimeAsync(30_000);

      expect(mockDataProvider).toHaveBeenCalledTimes(1);
      expect(currentMediaData.title).toBe('Live Title');
      expect(currentMediaData.chapters).toHaveLength(1);
      expect(currentMediaData.chapters[0].urn).toBe('urn:chap:420');
      expect(currentMediaData.intervals).toHaveLength(0);
      expect(currentMediaData.blockedSegments).toHaveLength(0);
      expect(eventSpy).toHaveBeenCalled();
      expect(updater.isPolling).toBe(true);

      await vi.advanceTimersByTimeAsync(30_000);

      expect(mockDataProvider).toHaveBeenCalledTimes(2);
      expect(currentMediaData.title).toBe('VOD Title');

      expect(currentMediaData.chapters).toHaveLength(1);
      expect(currentMediaData.chapters[0].urn).toBe('urn:chap:420');
      expect(currentMediaData.intervals).toHaveLength(1);
      expect(currentMediaData.blockedSegments).toHaveLength(1);

      expect(updater.isPolling).toBe(false);
      expect(updater.intervalId).toBeNull();
    });

    it.each(['ended', 'playerreset', 'error'])(
      'should stop polling when player triggers %s event',
      (eventName) => {
        player.currentSource = () => ({
          mediaData: {
            urn: 'urn:main:69',
            live: true,
          },
        });

        const updater = player.metadataUpdater;

        player.trigger('loadeddata');
        expect(updater.isPolling).toBe(true);

        player.trigger(eventName);
        expect(updater.isPolling).toBe(false);
        expect(updater.intervalId).toBeNull();
      }
    );
  });
});

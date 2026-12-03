import pillarbox, { SrgSsr, MediaComposition as pbwMediaComposition } from '@srgssr/pillarbox-web';
import { version } from '../package.json';
import MediaDataComparator from './media-data-comparator.js';

/**
 * Extended MediaComposition helper class for filtering chapters.
 *
 * @class
 * @extends pbwMediaComposition
 */
class MediaComposition extends pbwMediaComposition {
  /**
   * Returns chapters associated with the main chapter.
   *
   * Audio media types have no chapters and return an empty array.
   *
   * @returns {Object[]} the filtered chapter list
   */
  getChapters() {
    const AUDIO = 'AUDIO';
    const LIVESTREAM = 'LIVESTREAM';

    if (this.getMainChapter().mediaType === AUDIO ||
      this.getMainChapter().type === LIVESTREAM) return [];

    return this.chapterList.filter(({ fullLengthUrn, mediaType }) => {
      return this.getMainChapter().urn === fullLengthUrn
        && this.getMainChapter().mediaType === mediaType;
    });
  }
}

/**
 * @ignore
 * @type {typeof import('video.js/dist/types/component').default}
 */
const Component = pillarbox.getComponent('Component');

/**
 * Default options for the MetadataUpdater component.
 *
 * @type {{pollingInterval: number}}
 */
const DEFAULT_OPTIONS = {
  pollingInterval: 30_000,
};

/**
 * Configuration mapping metadata collection properties to their text track IDs.
 *
 * @type {Array<{property: string, trackId: string}>}
 */
const METADATA_PROPERTIES = [
  { property: 'chapters', trackId: 'srgssr-chapters' },
  { property: 'intervals', trackId: 'srgssr-intervals' },
  { property: 'blockedSegments', trackId: 'srgssr-blocked-segments' },
];

/**
 * Fired on the player when media metadata or time interval collections have changed.
 *
 * @event MetadataUpdater#srgssr/metadata-update
 * @type {Object}
 * @property {'srgssr/metadata-update'} type the event type
 * @property {Object} data the detected changes
 * @property {Object} [data.metadata] updated metadata properties and their new values
 * @property {{added: Object[], removed: Object[], updated: Object[]}} [data.chapters] chapter changes
 * @property {{added: Object[], removed: Object[], updated: Object[]}} [data.intervals] interval changes
 * @property {{added: Object[], removed: Object[], updated: Object[]}} [data.blockedSegments] blocked segment changes
 */

/**
 * MetadataUpdater component that polls mediaComposition at regular intervals
 * to update mediaData for live streams and dispatches events when changes are detected.
 *
 * @class
 * @extends Component
 */
class MetadataUpdater extends Component {
  /**
   * Creates an instance of MetadataUpdater.
   *
   * @param {import('@srgssr/pillarbox-web').Player} player the player instance
   * @param {Object} [options] component options
   * @param {number} [options.pollingInterval=30000] the polling interval in milliseconds
   * @param {Function} [ready] ready callback
   */
  constructor(player, options, ready) {
    const opts = pillarbox.obj.merge(
      DEFAULT_OPTIONS,
      options,
      { createEl: false }
    );

    super(player, opts, ready);

    this.intervalId = null;
    this.isPolling = false;

    this.startPolling = this.startPolling.bind(this);
    this.stopPolling = this.stopPolling.bind(this);

    this.on(player, 'loadeddata', this.startPolling);
    this.on(
      player,
      ['ended', 'dispose', 'playerreset', 'error'],
      this.stopPolling
    );
  }

  /**
   * Starts periodic polling if the media is eligible (live streams).
   */
  startPolling() {
    this.stopPolling();

    const { mediaData } = this.player().currentSource();

    if (
      !mediaData ||
      !(mediaData.live || this.player().liveTracker.isLive())
    ) return;

    this.isPolling = true;

    const delay = this.options().pollingInterval ||
      DEFAULT_OPTIONS.pollingInterval;

    this.intervalId = this.setInterval(async() => {
      await this.update(mediaData);
    }, delay);
  }

  /**
   * Stops periodic polling.
   */
  stopPolling() {
    this.isPolling = false;

    if (!this.intervalId) return;

    this.clearInterval(this.intervalId);
    this.intervalId = null;
  }

  /**
   * Fetches updated metadata for the given URN.
   *
   * @param {string} urn the URN of the media
   * @returns {Promise<{streamType: string, mediaData: Object}|undefined>} the fetched stream type and media data
   */
  async fetchMetadata(urn) {
    try {
      const mediaComposition = Object.assign(
        new MediaComposition(),
        await this.player().options().srgOptions.dataProvider(urn)
      );
      const mediaData = await SrgSsr.getMediaData(
        mediaComposition,
        this.player()
      );
      const srcMediaData = SrgSsr.composeSrcMediaData({}, mediaData);

      return srcMediaData.mediaData;
    } catch (error) {
      pillarbox.log.debug('MetadataUpdater', 'request failed', error);
    }
  }

  /**
   * Checks for metadata updates and emits an event if changes are found.
   *
   * @param {Object} mediaData the current media data
   * @returns {Promise<void>}
   */
  async update(mediaData) {
    if (!mediaData) return;

    try {
      const fetchedMediaData = await this.fetchMetadata(mediaData.urn);
      const updatedData = MediaDataComparator.diff(mediaData, fetchedMediaData);

      if (!MediaDataComparator.hasChanges(updatedData)) return;

      this.refreshMetadata(updatedData, mediaData);
      this.refreshIntervals(updatedData, mediaData);

      if (fetchedMediaData.dvr) return;

      this.stopPolling();
    } catch (error) {
      pillarbox.log.warn(
        'MetadataUpdater',
        'Failed to poll metadata updates:',
        error
      );
    }
  }

  /**
   * Dispatches a metadata update event if intervals have changed.
   *
   * @param {string} property the name of the metadata collection property
   * @param {{added: Object[], removed: Object[], updated: Object[]}} intervals the interval changes
   * @fires MetadataUpdater#srgssr/metadata-update
   */
  notifyMetadataUpdate(property, intervals) {
    const isUpdated = Object.values(intervals)
      .some(tableau => tableau.length > 0);

    if (!isUpdated) return;

    this.player().trigger({
      type: 'srgssr/metadata-update',
      data: {
        [property]: intervals
      },
    });
  }

  /**
   * Updates metadata properties in mediaData and triggers a change event.
   *
   * @param {{metadata: Object}} data the comparison result containing updated metadata
   * @param {Object} mediaData the target media data object to mutate
   * @fires MetadataUpdater#srgssr/metadata-update
   */
  refreshMetadata(data, mediaData) {
    if (!Object.values(data.metadata).length) return;

    Object.assign(mediaData, data.metadata);

    this.player().trigger({
      type: 'srgssr/metadata-update',
      data: {
        metadata: data.metadata
      },
    });
  }

  /**
   * Applies additions, updates, and removals to text tracks and mediaData collections.
   *
   * @param {Object} data the comparison result from {@link MediaDataComparator.diff}
   * @param {Object} mediaData the target media data object to mutate
   */
  refreshIntervals(data, mediaData) {
    METADATA_PROPERTIES.forEach(({ property, trackId }) => {
      if (!data[property]) return;

      const intervals = data[property];
      const mediaDataIntervals = mediaData[property];
      const getIdFunc = MediaDataComparator.keyOf[property];
      /** @type{TextTrack} */
      const track = this.player().textTracks().getTrackById(trackId);

      MetadataUpdater.addIntervals({
        intervals,
        mediaDataIntervals,
        track
      });
      MetadataUpdater.updateIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc
      });
      MetadataUpdater.removeIntervals({
        intervals,
        mediaDataIntervals,
        track,
        getIdFunc
      });

      this.notifyMetadataUpdate(property, intervals);
    });
  }

  /**
   * Adds new intervals to media data and creates corresponding cues on the text track.
   *
   * @static
   * @param {Object} params
   * @param {{added: Object[]}} params.intervals the interval diff object
   * @param {Object[]} params.mediaDataIntervals the target media data collection to update
   * @param {TextTrack} params.track the text track to add cues to
   */
  static addIntervals({ intervals, mediaDataIntervals, track }) {
    intervals.added.forEach(item => {
      mediaDataIntervals.push(item);

      SrgSsr.addTextTrackCue(track, item);
    });
  }

  /**
   * Updates existing intervals in media data and replaces their corresponding text track cues.
   *
   * @static
   * @param {Object} params
   * @param {{updated: Object[]}} params.intervals the interval diff object
   * @param {Object[]} params.mediaDataIntervals the target media data collection to update
   * @param {TextTrack} params.track the text track containing cues
   * @param {function(Object): *} params.getIdFunc returns an item's key
   */
  static updateIntervals({ intervals, mediaDataIntervals, track, getIdFunc }) {
    intervals.updated.forEach(item => {
      const entryIndex = mediaDataIntervals.findIndex(
        entry => getIdFunc(entry) === getIdFunc(item)
      );

      if (entryIndex < 0) return;

      mediaDataIntervals[entryIndex] = item;

      const cueToUpdate = track.cues.getCueById(getIdFunc(item));

      if (!cueToUpdate) return;

      track.removeCue(cueToUpdate);

      SrgSsr.addTextTrackCue(track, item);
    });
  }

  /**
   * Removes intervals from media data and deletes their corresponding cues from the text track.
   *
   * @static
   * @param {Object} params
   * @param {{removed: Object[]}} params.intervals the interval diff object
   * @param {Object[]} params.mediaDataIntervals the target media data collection to update
   * @param {TextTrack} params.track the text track containing cues
   * @param {function(Object): *} params.getIdFunc returns an item's key
   */
  static removeIntervals({ intervals, mediaDataIntervals, track, getIdFunc }) {
    intervals.removed.forEach(
      item => {
        const entryIndex = mediaDataIntervals.findIndex(
          entry => getIdFunc(entry) === getIdFunc(item)
        );

        if (entryIndex < 0) return;

        mediaDataIntervals.splice(entryIndex, 1);

        const cueToRemove = track.cues.getCueById(getIdFunc(item));

        if (!cueToRemove) return;

        track.removeCue(cueToRemove);
      }
    );
  }

  /**
   * Disposes of the component and cleans up listeners and timers.
   */
  dispose() {
    this.stopPolling();

    this.off(this.player(), 'loadeddata', this.startPolling);
    this.off(this.player(), ['ended', 'dispose', 'playerreset', 'error'], this.stopPolling);

    super.dispose();
  }

  /**
   * The version of the metadata-updater component.
   *
   * @static
   * @type {string}
   */
  static get VERSION() {
    return version;
  }
}

pillarbox.registerComponent('MetadataUpdater', MetadataUpdater);

export default MetadataUpdater;

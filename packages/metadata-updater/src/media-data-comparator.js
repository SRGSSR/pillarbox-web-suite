/**
 * Compares two media data states and returns their differences.
 *
 * Metadata is compared property by property, excluding `id`, `urn`, and the
 * `chapters`, `intervals`, and `blockedSegments` collections. These collections
 * are compared using a key specific to each item type.
 *
 * @class
 */
class MediaDataComparator {
  /**
   * Functions that return the identifying key for items in each collection.
   *
   * @static
   * @type {Object<string, function(Object): string>}
   * @property {(chapter: Object) => string} chapters returns the chapter's URN
   * @property {(blockedSegment: Object) => string} blockedSegments returns the blocked segment's URN
   * @property {(interval: Object) => string} intervals returns a key composed of the interval type and its markIn/markOut
   */
  static keyOf = {
    chapters: (chapter) => chapter.urn,
    blockedSegments: (blockedSegment) => blockedSegment.urn,
    intervals: (interval) => `${interval.type}:${interval.markIn}_${interval.markOut}`,
  };

  /**
   * Compares two values by serializing them to JSON.
   *
   * @static
   * @param {*} a the first value
   * @param {*} b the second value
   *
   * @returns {boolean} `true` if their JSON serializations are identical
   */
  static isObjectEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  /**
   * Indexes items in a `Map` using a key extraction function.
   *
   * @static
   * @param {Object[]} [items=[]] the items to index
   * @param {function(Object): *} [getItemId=() => {}] returns an item's key
   * @returns {Map<*, Object>} a map from each key to its item
   */
  static mapByKey(items = [], getItemId = () => { }) {
    return new Map(
      items.map((item) => [getItemId(item), item])
    );
  }

  /**
   * Compares two collections of intervals or other items with identifiable keys.
   *
   * Items are considered added or removed based on whether their key exists in
   * the other collection. An item present in both collections is considered
   * updated if its contents differ.
   *
   * @static
   * @param {Object[]} [prev=[]] the previous collection
   * @param {Object[]} [next=[]] the new collection
   * @param {function(Object): *} getItemId returns an item's key
   * @returns {{added: Object[], removed: Object[], updated: Object[]}} the comparison results
   */
  static diffTimeIntervals(prev = [], next = [], getItemId) {
    const prevMap = this.mapByKey(prev, getItemId);
    const nextMap = this.mapByKey(next, getItemId);

    const isNew = (item) => !prevMap.has(getItemId(item));
    const isRemoved = (item) => !nextMap.has(getItemId(item));
    const hasChanged = (item) => {
      return !isNew(item) &&
        !this.isObjectEqual(prevMap.get(getItemId(item)), item);
    };

    return {
      added: next.filter(isNew),
      removed: prev.filter(isRemoved),
      updated: next.filter(hasChanged),
    };
  }

  /**
   * Compares the metadata of two objects and returns the changed properties
   * from the new version.
   *
   * The `id`, `urn`, and collection keys defined in
   * {@link MediaDataComparator.keyOf} are ignored.
   *
   * @static
   * @param {Object} prev the previous metadata
   * @param {Object} next the new metadata
   * @returns {Object} an object containing the changed properties and their new values
   */
  static diffMetadata(prev, next) {
    const ignoredKeys = new Set(['id', 'urn', ...Object.keys(this.keyOf)]);
    const updatedMetadata = {};

    Object.entries(next)
      .forEach(([key, value]) => {
        if (
          ignoredKeys.has(key) || this.isObjectEqual(prev[key], value)
        ) return;

        updatedMetadata[key] = value;
      });

    return updatedMetadata;
  }

  /**
   * Compares two media objects and calculates changes to their metadata,
   * chapters, intervals, and blocked segments.
   *
   * @static
   * @param {Object} prev the previous media data state
   * @param {Object} next the new media data state
   * @returns {{
   *   metadata: Object,
   *   chapters: {added: Object[], removed: Object[], updated: Object[]},
   *   intervals: {added: Object[], removed: Object[], updated: Object[]},
   *   blockedSegments: {added: Object[], removed: Object[], updated: Object[]}
   * }} an object describing the detected changes
   */
  static diff(prev, next) {
    return {
      metadata: this.diffMetadata(prev, next),
      chapters: this.diffTimeIntervals(
        prev.chapters,
        next.chapters,
        this.keyOf.chapters
      ),
      intervals: this.diffTimeIntervals(
        prev.intervals,
        next.intervals,
        this.keyOf.intervals
      ),
      blockedSegments: this.diffTimeIntervals(
        prev.blockedSegments,
        next.blockedSegments,
        this.keyOf.blockedSegments
      ),
    };
  }

  /**
   * Checks whether the result of {@link MediaDataComparator.diff} contains
   * any metadata or collection changes.
   *
   * @static
   * @param {{
   *   metadata: Object,
   *   chapters: {added: Object[], removed: Object[], updated: Object[]},
   *   intervals: {added: Object[], removed: Object[], updated: Object[]},
   *   blockedSegments: {added: Object[], removed: Object[], updated: Object[]}
   * }} data the comparison result to check
   * @returns {boolean} `true` if at least one change was detected
   */
  static hasChanges(data) {
    const isMetadataChanged = Object.keys(data.metadata).length > 0;
    const isTimeIntervalsChanged = Object.keys(this.keyOf).some(
      (key) => Object.values(data[key]).some(
        (timeIntervals) => timeIntervals.length > 0
      )
    );

    return isMetadataChanged || isTimeIntervalsChanged;
  }
}


export default MediaDataComparator;

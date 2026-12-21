import videojs from 'video.js';
import { version } from '../package.json';
import './components/thumbnail-preview-overlay.js';

/**
 * @ignore
 * @type {typeof import('video.js/dist/types/plugin').default}
 */
const Plugin = videojs.getPlugin('plugin');
const log = videojs.log.createLogger('thumbnail-preview');

/**
 * Represents the ThumbnailPreview plugin that adds hover-based thumbnail
 * previews to the player's progress bar using a sprite sheet.
 */
export class ThumbnailPreview extends Plugin {

  /**
   * Creates an instance of a thumbnail preview plugin.
   *
   * @param {import('video.js/dist/types/player.js').default} player - The video.js player instance.
   * @param {Object} options - Configuration options.
   * @param {import('./components/thumbnail-preview-overlay.js').ThumbnailSpriteOptions} [options.sprite] - Sprite sheet configuration.
   * @param {import('./components/thumbnail-preview-overlay.js').BreakpointCoefficients} [options.breakpointsCoeficients] - Coefficients for responsive scaling.
   * @param {number} [options.displayThresholdHeight] - Height threshold under which the thumbnail is hidden.
   * @param {number} [options.resetPositionDelay=300] - Delay in milliseconds before resetting the thumbnail position after canceling (defaults to 300ms).
   * @param {function(import('video.js/dist/types/player.js').default): import('video.js/dist/types/control-bar/progress-control/progress-control').default} [options.findProgressControl] - Overrides how the progress control is found.
   */
  constructor(player, options) {
    super(player);

    options = this.options_ = videojs.obj.merge(this.options_, options);

    if (options.findProgressControl || this.isProgressControlDisabled()) {
      this.player.ready(() => this.attach(this.findProgressControl()));

      return;
    }

    this.player.options({
      controlBar: {
        progressControl: {
          thumbnailPreviewOverlay: options
        }
      }
    });

    this.player.ready(() => {
      const progressControl = this.player.controlBar.progressControl;

      this.thumbnailPreviewOverlay = progressControl.thumbnailPreviewOverlay;
      this.thumbnailPreviewOverlay.init();
    });
  }

  /**
   * Finds the progress control the thumbnail preview overlay is added to.
   *
   * @returns {import('video.js/dist/types/control-bar/progress-control/progress-control').default|undefined} The progress control, if available.
   */
  findProgressControl() {
    const { findProgressControl } = this.options_;

    if (findProgressControl) return findProgressControl(this.player);

    return this.player.children()
      .map(child => child.getChild?.('ProgressControl'))
      .find(Boolean);
  }

  /**
   * Adds the thumbnail preview overlay to a progress control.
   *
   * @param {import('video.js/dist/types/control-bar/progress-control/progress-control').default} [progressControl] - The progress control.
   */
  attach(progressControl) {
    if (!progressControl) {
      log.error(
        'Cannot initialize because no ProgressControl component was found ' +
        'in the player.'
      );

      return;
    }

    this.thumbnailPreviewOverlay = progressControl.addChild(
      'ThumbnailPreviewOverlay',
      this.options_
    );
    this.thumbnailPreviewOverlay.init();
  }

  /**
   * Determines whether the progress control is disabled in the player's options.
   *
   * @returns {boolean} `true` if progress control is disabled, otherwise `false`.
   */
  isProgressControlDisabled() {
    const playerOpts = this.player.options();

    return playerOpts.controlBar === false ||
      playerOpts.controlBar?.progressControl === false ||
      (playerOpts.children && !playerOpts.children.includes('controlBar'));
  }

  /**
   * Updates the sprite used for displaying thumbnails.
   *
   * @param {import('./components/thumbnail-preview-overlay.js').ThumbnailSpriteOptions} sprite - New sprite configuration.
   */
  updateSprite(sprite) {
    this.thumbnailPreviewOverlay.updateSprite(sprite);
  }

  /**
   * Resets the sprite and disables the thumbnail preview.
   */
  resetSprite() {
    this.thumbnailPreviewOverlay.resetSprite();
  }

  static get VERSION() {
    return version;
  }
}

videojs.registerPlugin('thumbnailPreview', ThumbnailPreview);

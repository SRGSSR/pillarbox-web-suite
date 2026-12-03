# Pillarbox Web: Metadata Updater

The Metadata Updater is a reusable Pillarbox component that periodically polls media compositions
for live streams to keep metadata, chapters, time intervals, and blocked segments up to date
during playback.

It integrates directly with the player lifecycle, automatically starting polling when a live source
loads, synchronizing `mediaData` and text track cues when changes are detected, dispatching update
events on the player, and stopping automatically when DVR ends or when playback ends, resets,
disposes, or encounters an error.

## Requirements

To use this component, you need the following installed on your system:

- Node.js

## Quick Start

To get started with this component, install it through the following command:

```bash
npm install --save @srgssr/pillarbox-web @srgssr/metadata-updater
```

For instructions on setting up Pillarbox, see the
[Quick Start guide](https://github.com/SRGSSR/pillarbox-web#quick-start).

Once the player is installed you can activate the component as follows:

```javascript
import pillarbox from '@srgssr/pillarbox-web';
import '@srgssr/metadata-updater';

const player = pillarbox('my-player', {
  metadataUpdater: {
    pollingInterval: 30_000
  }
});

player.on('srgssr/metadata-update', ({ data }) => {
  console.log('Metadata updated:', data);
});
```

You can also enable the component with its default options using `{ metadataUpdater: true }`.

## API Documentation

### MetadataUpdater

`MetadataUpdater` is the primary component responsible for polling metadata updates on live
streams. It attaches to the player without creating a DOM element (`createEl: false`), updates
`mediaData` and the corresponding SRG SSR text tracks (`srgssr-chapters`, `srgssr-intervals`,
`srgssr-blocked-segments`), and emits `srgssr/metadata-update` events whenever changes occur.

### Options

The `MetadataUpdater` component can be configured with the following options:

| Option            | Type     | Default | Description                                                               |
|-------------------|----------|---------|---------------------------------------------------------------------------|
| `pollingInterval` | `number` | `30000` | Time in milliseconds between consecutive metadata polling requests.       |

### Methods

| Method               | Description                                                                                                                                      |
|----------------------|--------------------------------------------------------------------------------------------------------------------------------------------------|
| `startPolling()`     | Starts periodic polling if the current source has `mediaData` and is a live stream (`mediaData.live` or `player.liveTracker.isLive()`).          |
| `stopPolling()`      | Stops periodic polling and clears the active polling timer.                                                                                      |
| `update(mediaData)`  | Fetches the latest metadata for `mediaData.urn`, applies detected metadata and interval changes, and stops polling if the stream is not DVR.     |
| `fetchMetadata(urn)` | Fetches and composes updated `mediaData` for the given URN using the player's configured `srgOptions.dataProvider`.                              |
| `dispose()`          | Stops polling, removes player event listeners, and disposes of the component.                                                                    |

### Events

| Event                    | Payload                                                                                       | Description                                                                                                      |
|--------------------------|-----------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------|
| `srgssr/metadata-update` | `{ data: { metadata?, chapters?, intervals?, blockedSegments? } }`                            | Fired on the player when metadata properties or interval collections (`added`, `removed`, `updated`) have changed. |

Each collection property (`chapters`, `intervals`, `blockedSegments`) contains an object with the
following structure:

```javascript
{
  added: [],
  removed: [],
  updated: []
}
```

## Contributing

For detailed contribution guidelines, refer to our [Contributing guide][contributing-guide].
Please adhere to the specified guidelines.

### Setting up a development server

Start the development server:

```bash
npm run start
```

This will start the server on `http://localhost:4200`. Open this URL in your browser to view the
demo page.

The video player (`player`) and the Pillarbox library (`pillarbox`) are exposed on the `window`
object, making it easy to access and manipulate from the browser's developer console for debugging.

#### Available URL parameters

The demo page supports several URL parameters that modify the behavior of the video player:

- `debug`: Set this to enable debugging mode.
- `ilHost`: Specifies the host for the data provider.
- `language`: Sets the language for the player interface.
- `urn`: Specifies the URN of the video to load. Default is `urn:rts:video:14683290`.

You can combine parameters in the URL like so:

```plaintext
http://localhost:4200/?language=fr&urn=urn:rts:video:14318206
```

## Licensing

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for more
details.

[contributing-guide]: https://github.com/SRGSSR/pillarbox-web-suite/blob/main/docs/README.md#contributing

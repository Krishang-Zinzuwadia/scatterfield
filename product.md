# Product Requirements Document

## Working Title: Scatterfield

**Version:** 1.0
**Status:** Final Product Definition
**Product Type:** Infinite spatial workspace with cloud-backed cross-device file synchronization
**Primary Platform:** Desktop
**Secondary Platforms:** Web and mobile
**Primary Audience:** Students, developers, designers, researchers, creators, and multi-device users

---

# 1. Executive Summary

Scatterfield is an infinite spatial workspace where users can store, arrange, connect, preview, search, and access all types of digital content across their devices.

Users can place text notes, images, PDFs, videos, links, folders, ZIP archives, code files, documents, and arbitrary files anywhere on an infinite canvas. Each item becomes a visual object that can be moved, grouped, connected, tagged, searched, versioned, and synchronized.

The product combines:

* The visual organization of an infinite whiteboard
* The storage capabilities of a cloud drive
* The convenience of a cross-device file-transfer tool
* The linking capabilities of a knowledge-management application
* The offline reliability of a local-first application

Devices do not need to be on the same network. Files and canvas changes synchronize securely through the internet.

The core product promise is:

> Drop anything onto the canvas once and access it everywhere.

---

# 2. Product Vision

Create a universal spatial workspace where users can visually organize everything they are working on and access it instantly from any device.

Scatterfield should become a personal digital workspace where users do not need to remember file paths or repeatedly send files between devices.

Instead of asking:

> Which folder did I save this in?

The user should think:

> It was beside my backend notes in the project area.

The canvas becomes both the interface and the organizational system.

---

# 3. Product Positioning

## 3.1 One-Line Description

A spatial workspace for storing, connecting, and syncing everything across your devices.

## 3.2 Alternative Description

Your files, notes, images, and ideas on one infinite canvas, available everywhere.

## 3.3 Product Category

Scatterfield sits between:

* Cloud storage
* Infinite whiteboards
* File-transfer applications
* Note-taking systems
* Visual knowledge-management tools
* Personal workspace applications

## 3.4 Core Differentiator

Scatterfield is not simply cloud storage displayed as cards.

The spatial position, visual grouping, relationships, device availability, and project context of every object are treated as first-class product information.

The canvas is not a viewer placed on top of a file system. It is the primary workspace.

---

# 4. Problem Statement

Digital content is commonly fragmented across:

* Local folders
* Cloud drives
* Messaging applications
* Note-taking applications
* Browser bookmarks
* Email attachments
* Desktop downloads
* Phones
* Tablets
* Work computers
* Personal computers

This creates several recurring problems:

1. Users forget where files were saved.
2. Related notes and files are separated across applications.
3. Moving files between devices requires repeated manual uploads or messages.
4. Folder hierarchies do not match how people visually remember projects.
5. Local transfer tools often require devices to be nearby or on the same network.
6. Infinite whiteboards are not designed for reliable arbitrary file storage.
7. Cloud drives provide storage but limited context and relationships.
8. Users cannot easily see which files are available locally on which devices.
9. Offline edits and interrupted uploads often produce confusion.
10. Users lack confidence that all devices contain the latest version.

Scatterfield solves these problems through one synchronized spatial workspace.

---

# 5. Goals

## 5.1 Primary Goals

Scatterfield must:

* Allow users to place arbitrary files and content on an infinite canvas.
* Synchronize canvas state and file metadata across devices.
* Allow users to access files from devices on different networks.
* Work offline for previously cached content.
* Resume interrupted uploads and downloads.
* Allow objects to be visually connected and grouped.
* Provide fast search across workspaces.
* Clearly communicate whether content is saved, uploading, downloaded, or offline.
* Preserve deleted items and earlier file versions.
* Remain intuitive for users without technical knowledge.

## 5.2 Secondary Goals

Scatterfield should:

* Reduce the need to send files to oneself.
* Replace deeply nested folders for project-based work.
* Support a mobile capture and access workflow.
* Provide rich previews for common file types.
* Allow multiple workspaces.
* Prepare the foundation for future collaboration.
* Support optional direct device transfer in the future.

## 5.3 Non-Goals for the Initial Release

The initial release will not attempt to provide:

* Full document editing comparable to Google Docs
* Advanced image or video editing
* Public social networking
* Git repository hosting
* Enterprise administration
* Advanced team permissions
* Real-time multiplayer collaboration
* Semantic AI search
* Automatic AI reorganization
* Peer-to-peer-only synchronization
* Full end-to-end encryption
* Unlimited free storage
* A complete operating-system file-system replacement

---

# 6. Target Users

## 6.1 Students

Students managing:

* Lecture notes
* Assignments
* PDFs
* Research references
* Code projects
* Screenshots
* Presentations
* ZIP submissions
* Links
* Group-project files

## 6.2 Developers

Developers managing:

* Source archives
* Architecture diagrams
* Environment files
* Documentation
* API references
* Build artifacts
* Deployment notes
* Screenshots
* Test results
* Repository links

## 6.3 Designers and Creators

Designers managing:

* Mood boards
* Images
* Fonts
* Videos
* Audio
* References
* Figma links
* Design exports
* Feedback
* Final deliverables

## 6.4 Researchers and Knowledge Workers

Researchers managing:

* Papers
* Notes
* Datasets
* Citations
* Connected ideas
* Reports
* Charts
* Source documents

## 6.5 Multi-Device Users

People who frequently move files between:

* Desktop computers
* Laptops
* Phones
* Tablets
* Work devices
* Personal devices

---

# 7. Product Principles

## 7.1 Local First

User actions must be stored locally before depending on the network.

The user should be able to:

* Open cached workspaces
* Move objects
* Edit notes
* Add files
* Create connections
* Search cached content

without an internet connection.

## 7.2 Everything Is an Object

Every piece of content should appear as an object on the canvas.

Examples:

* Text
* Image
* PDF
* Video
* Link
* ZIP
* Folder
* Code file
* Audio recording
* Generic binary file
* Device destination
* Visual region

## 7.3 Spatial Organization First

The interface should not force users to create a traditional folder hierarchy before adding content.

Regions, groups, placement, and connections should provide the primary organizational model.

## 7.4 Fast Capture

Creating or adding content should require one or two actions.

Examples:

* Double-click to create a note
* Drag a file to add it
* Paste a URL to create a link
* Share from mobile to send content to a workspace

## 7.5 Reliable Synchronization

Users must understand what is:

* Saved locally
* Uploaded
* Available everywhere
* Downloaded on a device
* Waiting for internet
* Experiencing an error

## 7.6 Progressive Complexity

Basic usage should remain simple.

Advanced features such as:

* Version history
* Connection styling
* Device rules
* Detailed metadata
* Export options
* Conflict resolution

should appear only when required.

## 7.7 Nothing Disappears Without Recovery

Deleting should move content to trash.

Replacing a file should create a version.

Failed uploads should preserve the local file.

Conflicts should preserve both versions by default.

## 7.8 User Ownership

Users must be able to:

* Download original files
* Export workspaces
* Clear local copies
* Delete cloud content
* Remove devices
* Permanently delete their account and data

---

# 8. Core Concepts

## 8.1 Workspace

A workspace is a separate infinite canvas.

Examples:

* Personal
* College
* Hackathon
* Design
* Research
* Work

A workspace contains:

* Objects
* Connections
* Regions
* Tags
* Viewport state
* Workspace settings
* Sync history

## 8.2 Scatterfield Object

A canvas object is any item placed on a workspace.

Object types include:

* Text note
* Image
* Video
* Audio
* PDF
* URL
* ZIP archive
* Folder
* Document
* Spreadsheet
* Presentation
* Code file
* Generic file
* Group
* Device inbox
* Embedded webpage

## 8.3 Connection

A connection is a visual relationship between two objects.

Connections may optionally use labels such as:

* Related to
* Depends on
* Created from
* Final version
* Reference
* Replaces
* Part of
* Send to

## 8.4 Region

A region is a named visual section of the canvas.

Examples:

* Research
* Backend
* Ideas
* In Progress
* Final Files
* Archive

Regions behave like visual containers but should not require users to understand a separate file-system hierarchy.

## 8.5 Group

A group temporarily or permanently combines multiple objects.

Groups are useful for:

* Moving several objects together
* Collapsing related objects
* Applying tags
* Exporting selections

## 8.6 Device Inbox

A device inbox represents one registered device.

Dragging a file into a device inbox requests that the file be downloaded and kept locally on that device.

Examples:

* Keep on Phone
* Download to Laptop
* Make available on Tablet

## 8.7 Local Availability

Each file can have one of the following states per device:

* Cloud only
* Waiting to download
* Downloading
* Available locally
* Paused
* Failed
* Removed locally

Removing a local copy must not delete the cloud file.

---

# 9. Platform Strategy

## 9.1 Desktop

Desktop is the primary creation and organization platform.

Primary desktop capabilities:

* Full infinite canvas
* Drag-and-drop files
* Multi-selection
* Detailed organization
* Device transfer controls
* Offline cache
* Full keyboard shortcuts
* Advanced file management

Target platforms:

* Windows
* macOS
* Linux

## 9.2 Web

The web application provides:

* Access from uninstalled devices
* Workspace viewing
* Lightweight editing
* Uploads and downloads
* Search
* Account management

Some native file-system capabilities may be limited.

## 9.3 Mobile

Mobile is primarily designed for:

* Capturing content
* Accessing content
* Downloading files
* Sharing content into Scatterfield
* Sending files to other devices
* Lightweight canvas editing
* Notes and search

Mobile should not attempt to expose every desktop control simultaneously.

---

# 10. Information Architecture

The product should use the following top-level navigation:

```text
Home
Workspaces
Recent
Starred
Offline
Transfers
Devices
Trash
Settings
```

The canvas remains the primary interface inside a workspace.

Users should be able to switch between:

* Scatterfield view
* List view
* Recent activity
* Transfer view

These views represent the same underlying objects.

---

# 11. Main Desktop Layout

The desktop interface contains four primary areas:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Workspace Bar                                                               │
├──────────────┬──────────────────────────────────────────────┬────────────────┤
│              │                                              │                │
│ Workspace    │                                              │ Inspector      │
│ Sidebar      │              Infinite Scatterfield                 │ Panel          │
│              │                                              │                │
│              │                                              │                │
├──────────────┴──────────────────────────────────────────────┴────────────────┤
│ Utility Bar                                                                 │
└──────────────────────────────────────────────────────────────────────────────┘
```

The canvas should occupy at least 75 percent of the screen during normal use.

The sidebar and inspector must be collapsible.

The inspector should remain closed by default after onboarding.

---

# 12. Visual Design Direction

## 12.1 Overall Style

The interface should feel like a calm digital desk.

Recommended qualities:

* Large open canvas
* Soft neutral background
* Rounded interface components
* Subtle shadows
* Minimal permanent controls
* Clear typography
* Smooth animations
* Limited use of borders
* Strong selection states
* Simple status language

The product should not resemble:

* A dense analytics dashboard
* A complicated design application
* A traditional file manager with floating cards
* An enterprise document-management system

## 12.2 Scatterfield Background

Default background:

* Soft off-white or gray
* Optional subtle dot grid

Available background options:

* Plain
* Dot grid
* Line grid
* Dark
* Custom color

The grid should fade as the user zooms out.

## 12.3 Color Usage

Color should communicate meaning.

Recommended usage:

* Blue: selected or active
* Green: synchronized or completed
* Amber: pending or offline
* Red: failure or destructive action
* Purple: relationships or connections
* User-selected soft colors: regions

Color must not be the only status signal.

## 12.4 Typography

Recommended hierarchy:

* Workspace title: 18 to 20 px
* Region title: 16 to 18 px
* Object title: 14 to 16 px
* Body text: 14 to 16 px
* Metadata: 12 to 13 px
* Status text: 12 to 13 px

Object details should progressively simplify at lower zoom levels instead of becoming unreadably small.

---

# 13. Intuitive Interaction Rules

## Rule 1: Dragging Has Predictable Meaning

* Drag on the canvas: move an object
* Drag from the operating system: add content
* Drag into a region: organize content
* Drag into a device inbox: make a file available on that device
* Drag between selected objects: create a connection when using a handle

## Rule 2: Double-Click Opens or Creates

* Double-click empty space: create a note
* Double-click an object: open it
* Double-click a region title: enter focus mode

## Rule 3: Selection Reveals Actions

Controls should appear after an object is selected.

The canvas should not permanently surround every object with buttons.

## Rule 4: Common Actions Require One or Two Steps

Actions such as:

* Add file
* Create note
* Search
* Download
* Move to device
* Delete
* Restore

should require no more than two direct interactions.

## Rule 5: Advanced Features Stay Hidden

Advanced configuration should remain available through:

* Inspector
* Context menu
* Command menu
* More actions menu

## Rule 6: File Location Is Always Understandable

The interface should clearly show:

* Available everywhere
* On this laptop
* On phone
* Cloud only
* Waiting to upload
* Waiting to download

## Rule 7: Failures Explain Whether Data Is Safe

Every error message must state:

1. What happened
2. Whether the file or edit is safe
3. What the user can do

Example:

```text
This file could not be uploaded.

It is still saved on your laptop.
Reconnect and try again.
```

---

# 14. Screen-by-Screen Wireframes

# 14.1 Screen 1: First Launch

## Purpose

Explain the product in one sentence and begin without overwhelming the user.

```text
┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│                              CANVAS                                  │
│                                                                      │
│                 Everything you need, on one canvas.                  │
│                                                                      │
│          Store files, notes, images, links, and projects.            │
│                 Access them across all your devices.                 │
│                                                                      │
│                    [ Create my first workspace ]                     │
│                                                                      │
│                         [ Import files ]                             │
│                                                                      │
│                 Already have an account? Sign in                     │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

## Requirements

* One dominant primary action
* No long feature list
* No pricing during first launch
* Sign-in should remain visible but secondary
* Support email, OAuth, and passkeys

---

# 14.2 Screen 2: Workspace Creation

```text
┌──────────────────────────────────────────────────────────────┐
│ Create a workspace                                           │
│                                                              │
│ Name                                                         │
│ [ Project Alpha                                      ]       │
│                                                              │
│ Start with                                                   │
│                                                              │
│ [ Blank Scatterfield ]  [ Project ]  [ Study ]  [ Design Board ]  │
│                                                              │
│                              [ Create workspace ]            │
└──────────────────────────────────────────────────────────────┘
```

Templates should create editable regions and sample placeholders.

They must not lock users into a predefined structure.

---

# 14.3 Screen 3: Guided First Workspace

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Scatterfield   Project Alpha ▼      Search everything...              ✓ Saved     │
├──────────────┬───────────────────────────────────────────────────────────────┤
│ Workspaces   │                                                               │
│              │            Drop anything here                                 │
│ Personal     │                                                               │
│ Project Alpha│     Add a file, image, ZIP, PDF, link, or folder.             │
│              │                                                               │
│ Devices      │       [ Add something ]     [ Use a template ]                │
│ Laptop       │                                                               │
│ Phone        │          Tip: Double-click anywhere to add a note.            │
│              │                                                               │
│ Trash        │                                                               │
├──────────────┴───────────────────────────────────────────────────────────────┤
│ + Add         100% zoom            Minimap                                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

## Guided Actions

The first workspace may contain three temporary prompts:

1. Drop a file
2. Double-click to create a note
3. Connect two objects

Each prompt disappears when completed.

All prompts disappear permanently after onboarding.

---

# 14.4 Screen 4: Main Scatterfield

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◉ Scatterfield   Project Alpha ▼      Search everything...        ✓ Saved     K   │
├──────────────┬───────────────────────────────────────────────┬───────────────┤
│              │                                               │               │
│ Workspaces   │    ┌─────────────────────────────────────┐    │ Properties    │
│              │    │ Research                            │    │               │
│ Personal     │    │                                     │    │ server.zip    │
│ College      │    │ [PDF] ───── [Notes]                 │    │ 428 MB        │
│ Project Alpha│    │    │                                │    │               │
│              │    │    └──── [server.zip]               │    │ Available on  │
│ Devices      │    └─────────────────────────────────────┘    │ ✓ Laptop      │
│ ● Laptop     │                                               │ ○ Phone       │
│ ● Phone      │                [Design references]            │               │
│              │                                               │ [Download]    │
│ Trash        │                                               │ [History]     │
│              │                                               │               │
├──────────────┴───────────────────────────────────────────────┴───────────────┤
│ + Add       72% zoom       Minimap             Uploading 1 file             │
└──────────────────────────────────────────────────────────────────────────────┘
```

## Main Scatterfield Requirements

* Scatterfield occupies most of the screen
* Sidebar and inspector are collapsible
* Search remains globally available
* Sync state remains visible
* Utility bar remains compact
* Inspector only opens when needed
* Scatterfield interactions continue while files upload

---

# 14.5 Screen 5: Quick Add Menu

The user can open the menu through:

* Floating `+` button
* Right-click on empty canvas
* Keyboard shortcut
* Command menu

```text
┌──────────────────────┐
│ Add                  │
│                      │
│ Note             N   │
│ File             U   │
│ Image                │
│ Link                 │
│ Folder               │
│ Region               │
│ Device inbox         │
└──────────────────────┘
```

The menu should support keyboard navigation.

The most recently used actions may appear first after repeated use.

---

# 14.6 Screen 6: File Drag and Upload

While dragging files:

```text
┌──────────────────────────────────────────────────────────────┐
│                                                              │
│                 Drop to add 3 files                          │
│                                                              │
│       They will be uploaded and available on your devices.   │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

Immediately after dropping:

```text
┌──────────────────────────────┐
│ Preview                      │
│                              │
├──────────────────────────────┤
│ project-final.zip            │
│ Uploading · 42%              │
│ █████████░░░░░░░░░░          │
└──────────────────────────────┘
```

The user must be able to:

* Move the object
* Resize it
* Connect it
* Add it to a region
* Rename its canvas label

before the upload completes.

---

# 14.7 Screen 7: Object Selection

Selected object:

```text
                [ Open | Download | Connect | More ]

┌──────────────────────────────┐
│ Preview                      │
│                              │
├──────────────────────────────┤
│ project-final.zip            │
│ ZIP · 428 MB · Synced        │
└──────────────────────────────┘
```

Selection should reveal:

* Clear outline
* Resize handles
* Connection handles
* Contextual toolbar
* Optional inspector details

Hover should reveal only the most common actions.

---

# 14.8 Screen 8: Multi-Selection

```text
             [ Group | Align | Tag | Move to region | Delete ]

       ┌────────────┐       ┌────────────┐
       │   Notes    │       │  PDF File  │
       └────────────┘       └────────────┘

                   ┌────────────┐
                   │ server.zip │
                   └────────────┘
```

Multi-selection must support:

* Grouping
* Alignment
* Distribution
* Tagging
* Moving to a region
* Downloading
* Exporting
* Deleting

---

# 14.9 Screen 9: Text Note

Double-clicking empty space creates an editable note immediately.

```text
┌──────────────────────────────────────┐
│ Backend architecture                 │
│                                      │
│ - Authentication service             │
│ - File upload worker                 │
│ - WebSocket sync                     │
│                                      │
└──────────────────────────────────────┘
```

Formatting appears only when:

* Text is selected
* The formatting menu is opened
* A keyboard shortcut is used

Supported formatting:

* Heading
* Bold
* Italic
* Underline
* Lists
* Checklists
* Code
* Links
* Quotes

---

# 14.10 Screen 10: Create Connection

When an object is selected, small handles appear.

```text
┌──────────────┐                      ┌──────────────┐
│ API Notes    │ ○──────────────────○ │ server.zip   │
└──────────────┘                      └──────────────┘
```

After connection:

```text
┌──────────────┐     depends on       ┌──────────────┐
│ API Notes    │ ───────────────────▶ │ server.zip   │
└──────────────┘                      └──────────────┘
```

The relationship label is optional.

Connections should:

* Follow objects when moved
* Fade when unrelated objects are selected
* Show increased contrast when selected
* Support directional or non-directional modes

---

# 14.11 Screen 11: Region

```text
┌─────────────────────────────────────────────────────┐
│ Backend                                             │
│                                                     │
│   [API Notes]      [server.zip]      [Diagram]      │
│                                                     │
└─────────────────────────────────────────────────────┘
```

Users can:

* Create a region by dragging an area
* Name it immediately
* Resize it
* Move it with its contents
* Lock it
* Collapse it
* Apply a soft background color
* Enter focus mode

## Region Focus Mode

```text
Project Alpha / Backend

┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│      [API Notes]         [server.zip]         [Diagram]           │
│                                                                  │
│      [Database]          [Deployment]         [Tests]             │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

Other workspace content becomes hidden or faded.

---

# 14.12 Screen 12: Device Inbox

```text
┌──────────────────────────────┐
│ Phone                        │
│ Online                       │
│                              │
│ Drop files here              │
│ to keep them on this device  │
└──────────────────────────────┘
```

While dragging a file over it:

```text
Keep this file on Phone
```

After dropping:

```text
Downloading to Phone · 42%
```

After completion:

```text
Available on Phone
```

The file should not be duplicated in cloud storage.

Only the desired device availability state changes.

---

# 14.13 Screen 13: Device Availability Menu

```text
Keep available on

☑ Laptop
☑ Phone
☐ Tablet

Cloud copy remains available.
Removing a device copy will not delete the file.
```

The application must clearly distinguish:

* Delete file everywhere
* Remove from this device

These actions must never appear beside each other without explanatory text.

---

# 14.14 Screen 14: Search

Accessible through:

* Search field
* Ctrl or Cmd + K
* Ctrl or Cmd + F

```text
┌──────────────────────────────────────────────────────────────┐
│ Search everything...                                        │
├──────────────────────────────────────────────────────────────┤
│ Recent                                                       │
│ Backend architecture                                         │
│ final-build.zip                                              │
│ Design references                                            │
│                                                              │
│ Results                                                      │
│ server.zip              Project Alpha / Backend              │
│ Server notes            College / Assignment                 │
│ API reference           Personal / Resources                 │
└──────────────────────────────────────────────────────────────┘
```

Selecting a result should:

1. Open the correct workspace
2. Navigate to the object
3. Zoom appropriately
4. Highlight the object
5. Preserve back navigation

Optional filters:

* Workspace
* Region
* Type
* Date
* Tag
* Size
* Device availability

Filters remain hidden until requested.

---

# 14.15 Screen 15: Sync Status Panel

Top-bar summary:

```text
✓ Saved
```

Expanded panel:

```text
┌──────────────────────────────────────────────┐
│ Sync                                         │
│                                              │
│ ✓ Scatterfield changes saved                       │
│ ↑ Uploading project-final.zip · 62%          │
│ ↓ Downloading video.mp4 to Phone · 18%       │
│                                              │
│ Last fully synced: Just now                  │
│                                              │
│ [ View transfer details ]                    │
└──────────────────────────────────────────────┘
```

Possible top-level states:

* Saved
* Syncing
* Uploading 2 files
* Downloading to Phone
* Offline
* Sync issue

---

# 14.16 Screen 16: Offline Mode

```text
┌──────────────────────────────────────────────────────────────┐
│ ○ Offline                                                    │
│                                                              │
│ Changes are saved on this device.                            │
│ They will sync when your connection returns.                 │
└──────────────────────────────────────────────────────────────┘
```

An offline-added file displays:

```text
Waiting for internet
Saved on this device
```

Offline mode should never imply that local changes are lost.

---

# 14.17 Screen 17: Upload Failure

```text
┌──────────────────────────────┐
│ project-final.zip            │
│                              │
│ Upload paused                │
│ File is safe on this laptop  │
│                              │
│ [ Try again ]  [ Details ]   │
└──────────────────────────────┘
```

Technical details remain hidden unless requested.

---

# 14.18 Screen 18: File Conflict

```text
┌──────────────────────────────────────────────────────────┐
│ Two versions were created                                │
│                                                          │
│ Laptop version · 8:42 PM                                 │
│ Phone version · 8:45 PM                                  │
│                                                          │
│ No version has been deleted.                             │
│                                                          │
│ [ Keep both ]       [ Compare versions ]                 │
└──────────────────────────────────────────────────────────┘
```

The default action should preserve both versions.

---

# 14.19 Screen 19: Version History

```text
┌──────────────────────────────────────────────────────────┐
│ Version history                                          │
│                                                          │
│ Today                                                    │
│ 8:45 PM   Replaced from Phone           Current          │
│ 7:12 PM   Uploaded from Laptop                            │
│                                                          │
│ Yesterday                                                │
│ 4:30 PM   Original version                               │
│                                                          │
│ [ Download ]   [ Restore ]                               │
└──────────────────────────────────────────────────────────┘
```

Replacing a file must preserve:

* Scatterfield position
* Connections
* Tags
* Region association
* Object identity

---

# 14.20 Screen 20: Trash

```text
┌──────────────────────────────────────────────────────────────┐
│ Trash                                                       │
│                                                              │
│ server-old.zip        Deleted today       [ Restore ]        │
│ Notes draft           Deleted yesterday   [ Restore ]        │
│ Old diagram.png       12 days remaining   [ Restore ]        │
│                                                              │
│                                        [ Empty trash ]       │
└──────────────────────────────────────────────────────────────┘
```

Suggested retention:

* 30 days for free accounts
* Longer configurable retention for paid accounts

---

# 14.21 Screen 21: List View

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Name                 Type       Region       Modified       Availability │
├──────────────────────────────────────────────────────────────────────────┤
│ server.zip           ZIP        Backend      Today          Laptop       │
│ API Notes            Note       Backend      Today          Everywhere   │
│ architecture.pdf     PDF        Research     Yesterday      Cloud only   │
│ demo.mp4             Video      Final        Monday         Phone        │
└──────────────────────────────────────────────────────────────────────────┘
```

List view should support:

* Sorting
* Bulk selection
* Filtering
* Downloading
* Moving to regions
* Tagging
* Deleting

It must not create a separate organizational system.

---

# 14.22 Screen 22: Mobile Home

```text
┌─────────────────────────────┐
│ Good evening                │
│                             │
│ Recent Workspaces           │
│ [ Project Alpha ]           │
│ [ College ]                 │
│ [ Personal ]                │
│                             │
│ Quick Actions               │
│ [ Scan ] [ Upload ]         │
│ [ Note ] [ Photo ]          │
│                             │
│ Transfers                   │
│ final-build.zip · 42%       │
│                             │
│ Home Scatterfield Add Transfers Me│
└─────────────────────────────┘
```

Mobile home prioritizes:

* Recent workspaces
* Quick capture
* Transfers
* Offline files

---

# 14.23 Screen 23: Mobile Scatterfield

```text
┌─────────────────────────────┐
│ Project Alpha       Search  │
├─────────────────────────────┤
│                             │
│       [Research Region]     │
│                             │
│  [PDF] ───── [Notes]        │
│                 │           │
│              [ZIP]          │
│                             │
│                             │
├─────────────────────────────┤
│ Home Scatterfield  +  Transfers Me│
└─────────────────────────────┘
```

Mobile canvas supports:

* Pinch zoom
* Two-finger pan
* One-finger selection
* Long-press context menu
* Object opening
* Lightweight movement
* Search
* Region focus mode

Complex connection editing may remain secondary.

---

# 14.24 Screen 24: Mobile Capture

```text
┌─────────────────────────────┐
│ Add to Scatterfield               │
│                             │
│ [ Take photo ]              │
│ [ Scan document ]           │
│ [ Upload file ]             │
│ [ Create note ]             │
│ [ Record audio ]            │
│ [ Paste link ]              │
│                             │
└─────────────────────────────┘
```

After selecting content:

```text
Choose workspace

● Project Alpha
○ College
○ Personal

Region
[ Backend ▼ ]

[ Add to canvas ]
```

---

# 14.25 Screen 25: Mobile Share Sheet

Flow:

1. User shares content from another application.
2. Scatterfield opens as a share destination.
3. User selects a workspace.
4. User optionally selects a region.
5. User confirms.
6. Content appears on the canvas.
7. A completion notification is shown.

The process should require no more than two decisions after selecting Scatterfield.

---

# 14.26 Screen 26: Settings

```text
Settings

General
- Appearance
- Theme
- Scatterfield background
- Reduced motion

Sync
- Background syncing
- Mobile data usage
- Upload limits
- Download behavior

Storage
- Cloud usage
- Local cache
- Offline files
- Clear local copies

Devices
- Laptop
- Phone
- Tablet

Security
- Passkeys
- Active sessions
- Application lock

Notifications
- Transfer completion
- Sync issues
- New device sign-in
```

Settings should use plain language and avoid technical synchronization terminology.

---

# 15. Functional Requirements

# 15.1 Authentication and Accounts

The system must support:

* Email authentication
* OAuth authentication
* Passkeys
* Session management
* Account recovery
* Sign-out from all devices
* Device registration
* Device revocation
* New-device security notifications

Each device record should include:

* Device name
* Device type
* Operating system
* Trusted status
* Last active time
* Synchronization status
* Local storage usage

---

# 15.2 Workspace Management

Users must be able to:

* Create a workspace
* Rename a workspace
* Duplicate a workspace
* Delete a workspace
* Restore a workspace
* Export a workspace
* Import a workspace
* Switch between workspaces
* Reorder workspaces
* Set workspace thumbnails
* View recent workspaces

Each workspace must store:

* Name
* Owner
* Creation date
* Last modified date
* Viewport
* Objects
* Connections
* Regions
* Tags
* Workspace settings
* Synchronization version

---

# 15.3 Infinite Scatterfield

The canvas must support:

* Infinite panning
* Smooth zooming
* Mouse navigation
* Trackpad navigation
* Touch gestures
* Object selection
* Multi-selection
* Dragging
* Resizing
* Rotation where appropriate
* Copy and paste
* Undo and redo
* Alignment guides
* Optional snap-to-grid
* Keyboard shortcuts
* Minimap
* Fit-to-content
* Jump-to-object
* Object locking
* Layer ordering

## Performance Targets

The canvas should remain usable with:

* At least 2,000 lightweight objects in one workspace
* At least 500 objects visible in the viewport
* At least 100 visible connections

Objects outside the viewport should be virtualized.

---

# 15.4 Content Creation

Users must be able to add content through:

* Drag and drop
* File picker
* Clipboard paste
* Mobile share sheet
* Camera
* Document scanner
* Audio recording
* URL import
* Device inbox
* Folder import

Clipboard behavior:

* Text becomes a note
* URL becomes a link card
* Image becomes an image object
* File becomes a file object
* Multiple files become a temporary group

---

# 15.5 Text Objects

Users must be able to:

* Create plain or rich-text notes
* Add headings
* Add lists
* Add checkboxes
* Add links
* Format code
* Resize notes
* Search note content
* Edit notes offline
* View note history

Text should use a conflict-resistant collaborative data model.

---

# 15.6 File Objects

Each file object should display:

* Preview
* File name
* File type
* File size
* Upload state
* Download state
* Date added
* Last modified date
* Local availability
* Version information

Supported categories:

* Images
* Videos
* Audio
* PDFs
* Archives
* Documents
* Spreadsheets
* Presentations
* Code files
* Plain text
* Generic binary files

Unknown extensions should not be rejected unless they violate security rules.

---

# 15.7 File Uploads

The upload system must support:

* Multipart uploads
* Chunked uploads
* Resume after interruption
* Background uploads
* Retry with exponential backoff
* Upload progress
* Cancellation
* Duplicate detection
* Integrity validation
* Maximum file-size enforcement
* Abandoned-upload cleanup

Suggested initial chunk size:

* 8 MB to 32 MB
* Dynamically adjusted based on connection quality

Completed uploads must be verified using a cryptographic hash.

---

# 15.8 File Downloads

The download system must support:

* Manual download
* Device inbox download
* Offline pinning
* Background download
* Resume after interruption
* Progress display
* Cancellation
* Integrity verification
* Local storage management
* Removal of local copies

---

# 15.9 Previews

The MVP should support previews for:

* Images
* PDFs
* Plain text
* Markdown
* Code files
* Audio
* Video
* URLs

Future previews may support:

* ZIP file trees
* Office documents
* 3D models
* Design files
* Datasets
* Repository summaries

Preview generation must occur in an isolated environment.

---

# 15.10 Connections

Users must be able to:

* Connect two objects
* Add an optional label
* Change direction
* Remove a connection
* Hide connections
* Filter by connection type
* Navigate between connected objects

Connections must remain attached when objects move.

---

# 15.11 Regions and Groups

Users must be able to:

* Group objects
* Ungroup objects
* Collapse groups
* Create regions
* Resize regions
* Rename regions
* Lock regions
* Move regions with contents
* Focus a region
* Add objects to regions through drag and drop

---

# 15.12 Search

Search must support:

* File names
* Note content
* URLs
* Tags
* Object types
* Region names
* Connection labels
* File metadata

Search results must include:

* Object preview
* Object type
* Workspace
* Region
* Last modified time
* Jump-to-object action

Future search capabilities:

* PDF text indexing
* OCR
* Search inside archives
* Semantic search
* Code-content search

---

# 15.13 Tags

Users must be able to:

* Create tags
* Rename tags
* Delete tags
* Apply tags
* Remove tags
* Apply tags to multiple objects
* Filter by tags
* Search tags

Tags may work across workspaces.

---

# 15.14 Offline Mode

Offline mode must allow users to:

* Open cached workspaces
* Move objects
* Resize objects
* Edit text
* Create text objects
* Add files locally
* Create connections
* Delete objects
* Rename objects
* Search cached content

Offline actions must be stored in a durable local operation log.

When connectivity returns, the client should:

1. Upload pending files
2. Send pending operations
3. Receive remote operations
4. Merge compatible changes
5. Preserve conflicts
6. Update local state
7. Confirm synchronization

---

# 15.15 Synchronization

The system must synchronize:

* Object positions
* Object dimensions
* Metadata
* Text
* Connections
* Regions
* Tags
* File versions
* Deletions
* Workspace settings
* Device availability requests

Synchronization must be:

* Incremental
* Resumable
* Idempotent
* Conflict resistant
* Durable across restarts
* User observable

User-visible states:

* Saved
* Syncing
* Waiting for internet
* Uploading
* Downloading
* Conflict
* Sync failed

---

# 15.16 Device Inboxes

Users must be able to:

* Create or show device inboxes
* Drag files into a device inbox
* Select multiple destination devices
* Cancel pending downloads
* View transfer status
* Receive completion notifications
* Remove local copies

Text notes and links synchronize as metadata and do not require large file transfer.

---

# 15.17 Notifications

Users may receive notifications when:

* A file finishes downloading
* A large upload completes
* A synchronization issue occurs
* Device storage is nearly full
* A conflict requires review
* A new device signs in
* A requested offline file becomes available

Notifications must be configurable.

---

# 15.18 Trash and Recovery

Deleted objects should enter trash.

Users must be able to:

* Restore objects
* Permanently delete objects
* Empty trash
* View deletion dates
* View original workspaces
* Restore previous file versions

---

# 15.19 Export and Import

Users must be able to export:

* Individual files
* Selected objects
* Regions
* Entire workspaces
* Layout metadata
* Connections
* Tags

Suggested workspace export format:

```text
workspace.json
objects/
files/
previews/
metadata/
```

The format should be documented and portable.

---

# 16. Core User Flows

# 16.1 Add and Sync a File

1. User opens a desktop workspace.
2. User drags a ZIP file onto the canvas.
3. A temporary object appears immediately.
4. The client calculates a content hash.
5. The backend checks for an existing user-owned copy.
6. Missing chunks upload.
7. Progress appears on the object.
8. Metadata synchronizes.
9. The object appears on other devices.
10. Other devices show the file as cloud-only.
11. The user downloads or pins it locally when needed.

---

# 16.2 Send a File to a Phone

1. User selects a file.
2. User drags it into the phone inbox.
3. The backend records the desired device state.
4. The phone receives a sync event.
5. The phone begins downloading.
6. Progress appears on both devices.
7. The phone verifies the file hash.
8. The file becomes available locally.

---

# 16.3 Work Offline

1. User opens a cached workspace offline.
2. User creates notes and moves objects.
3. Changes enter the local operation log.
4. User adds a file.
5. The file remains stored locally and pending.
6. Internet connectivity returns.
7. Operations synchronize.
8. The file upload resumes.
9. Remote changes merge.
10. The workspace returns to the saved state.

---

# 16.4 Search and Navigate

1. User opens global search.
2. User searches by name or phrase.
3. Results appear across workspaces.
4. User selects a result.
5. The relevant workspace opens.
6. Scatterfield navigates to the object.
7. The object is highlighted.

---

# 16.5 Replace a File

1. User selects a file object.
2. User chooses Replace file.
3. User selects the new version.
4. The new file uploads.
5. The object preserves its position and connections.
6. The previous file remains in version history.
7. Other devices receive the new version metadata.

---

# 17. Synchronization and Conflict Strategy

## 17.1 Scatterfield Operations

Scatterfield metadata should synchronize through an operation-based system.

Each operation should include:

* Operation ID
* Workspace ID
* Object ID
* Device ID
* User ID
* Operation type
* Payload
* Logical timestamp
* Creation time

Operation examples:

* Create object
* Move object
* Resize object
* Update metadata
* Create connection
* Delete object
* Restore object
* Add to region
* Change device availability

## 17.2 Text Synchronization

Text should use a CRDT implementation such as:

* Yjs
* Automerge

This prevents one device from silently overwriting another device’s note edits.

## 17.3 Position Conflicts

For object position:

* Final drag positions should be committed
* Intermediate movement may be broadcast but not permanently stored
* Latest valid committed movement may win
* Device and session identifiers should be retained for diagnostics

## 17.4 File Conflicts

Files must not be automatically merged.

When two devices replace the same file before synchronization:

* Preserve both versions
* Mark the newest server-ordered version as current
* Notify the user
* Allow comparison and restoration

## 17.5 Deletion Conflicts

Deletion should create a tombstone.

A later offline edit to a deleted object should result in:

* A restored copy
* A conflict copy
* A recovery prompt

No data should be permanently discarded during automatic conflict handling.

---

# 18. File Storage Strategy

## 18.1 Content-Addressed Storage

Files should use a cryptographic content hash.

```text
SHA-256(file contents) → content identifier
```

Benefits:

* Duplicate detection
* Integrity validation
* Efficient version storage
* Reliable resumable transfers

## 18.2 Deduplication

Initial deduplication should occur per user.

The same user uploading an identical file twice should consume storage once.

Global cross-user deduplication should not be implemented without detailed privacy analysis.

## 18.3 Object Storage

Binary files should use S3-compatible object storage.

Possible providers:

* Cloudflare R2
* Amazon S3
* Backblaze B2
* Tigris
* MinIO

The main database stores metadata and references, not raw file bytes.

---

# 19. Recommended Technical Architecture

## 19.1 Desktop Client

Recommended stack:

* Tauri
* React
* TypeScript
* SQLite
* Local filesystem cache

Desktop responsibilities:

* Scatterfield rendering
* Native drag and drop
* Local file access
* Offline operation log
* Background uploads
* Background downloads
* Device storage management

## 19.2 Web Client

Recommended stack:

* React
* TypeScript
* IndexedDB
* Service workers

## 19.3 Mobile Client

Recommended stack:

* React Native
* SQLite
* Native filesystem modules
* Native share-sheet integration
* Background transfer support

## 19.4 Scatterfield Engine

Recommended MVP options:

* tldraw SDK
* React Flow

A custom renderer should only be developed after validating product demand or encountering performance or licensing limitations.

## 19.5 Backend

Suggested MVP stack:

* FastAPI or Go
* PostgreSQL
* Redis
* WebSockets
* Background workers
* Cloudflare R2 or S3

Possible services:

* Authentication service
* Workspace API
* Sync service
* File service
* Preview worker
* Search service
* Notification service

## 19.6 Realtime Communication

Use WebSockets for:

* Sync operations
* Device status
* Upload completion
* Download requests
* Presence
* Future collaboration

Use REST or RPC for:

* Authentication
* Workspace creation
* File upload initialization
* Signed download authorization
* Search
* Settings

---

# 20. Local Data Architecture

Desktop and mobile clients should store:

* Workspace metadata
* Scatterfield object state
* Pending operations
* Synchronization checkpoints
* Cached previews
* Downloaded files
* Upload progress
* Download progress
* Device state
* Search index for cached content

Suggested local technologies:

* SQLite for metadata
* Local filesystem for file blobs
* IndexedDB for web
* Persistent queue for pending operations

---

# 21. Proposed Data Model

## User

```text
User
- id
- email
- name
- avatar_url
- storage_used
- storage_limit
- created_at
- updated_at
```

## Device

```text
Device
- id
- user_id
- name
- platform
- operating_system
- trusted
- last_active_at
- local_storage_limit
- created_at
```

## Workspace

```text
Workspace
- id
- owner_id
- name
- thumbnail_url
- version
- created_at
- updated_at
- deleted_at
```

## Scatterfield Object

```text
ScatterfieldObject
- id
- workspace_id
- object_type
- x
- y
- width
- height
- rotation
- z_index
- title
- metadata
- file_reference_id
- created_by
- created_at
- updated_at
- deleted_at
```

## File Reference

```text
FileReference
- id
- owner_id
- current_version_id
- display_name
- mime_type
- total_size
- created_at
- updated_at
```

## File Version

```text
FileVersion
- id
- file_reference_id
- content_hash
- object_storage_key
- size
- mime_type
- created_by_device_id
- created_at
```

## Connection

```text
Connection
- id
- workspace_id
- source_object_id
- target_object_id
- direction
- label
- style
- created_at
- updated_at
```

## Region

```text
Region
- id
- workspace_id
- name
- x
- y
- width
- height
- style
- created_at
- updated_at
```

## Device File State

```text
DeviceFileState
- device_id
- file_version_id
- desired_state
- actual_state
- bytes_downloaded
- local_path_reference
- updated_at
```

## Sync Operation

```text
SyncOperation
- id
- workspace_id
- object_id
- device_id
- user_id
- operation_type
- payload
- logical_timestamp
- created_at
- acknowledged_at
```

---

# 22. Security Requirements

## 22.1 Authentication

* Secure session tokens
* Token rotation
* Device revocation
* Rate limiting
* Passkeys
* Suspicious sign-in detection
* Sign-out from all devices

## 22.2 File Security

* TLS in transit
* Encryption at rest
* Short-lived signed URLs
* File validation
* Malware scanning where practical
* No automatic execution
* Isolated preview generation
* Integrity verification

## 22.3 Access Control

Every workspace, object, file, version, and download request must be checked against the authenticated user’s permissions.

Storage URLs must not be permanently public.

## 22.4 Local Security

Applications should:

* Use operating-system credential storage
* Protect local authentication tokens
* Support application lock
* Allow cache clearing
* Avoid exposing raw encryption keys
* Protect sensitive local metadata

## 22.5 Future End-to-End Encryption

Possible future requirements:

* Client-side file encryption
* Device keys
* Recovery keys
* Secure device pairing
* Encrypted previews
* Limited server-side search

End-to-end encryption should only be included in the MVP if privacy becomes the central product promise.

---

# 23. Performance Requirements

## 23.1 Scatterfield

* Cached workspace opens in under 2 seconds under typical conditions
* Object selection responds within 100 milliseconds
* Contextual toolbar appears within 150 milliseconds
* Scatterfield targets 60 frames per second
* Off-screen objects are virtualized
* Large previews load progressively
* Low-resolution thumbnails appear first

## 23.2 Search

* Local search begins returning results within 300 milliseconds
* Search should remain usable offline for cached content

## 23.3 Synchronization

* Metadata changes should appear on another online device within approximately 2 seconds under normal conditions
* Sync must survive application restarts
* Duplicate operations must not corrupt state
* Unchanged files must not upload again

## 23.4 Transfers

* Uploads resume from the latest confirmed chunk
* Downloads resume from the latest confirmed chunk or byte range
* The canvas remains usable during transfers
* Every completed transfer is hash-verified

---

# 24. Accessibility Requirements

Scatterfield must support:

* Full keyboard operation
* Screen reader labels
* Focus indicators
* High-contrast mode
* Reduced motion
* Interface scaling
* Non-color status indicators
* Touch targets of at least 44 by 44 pixels
* Search-based navigation
* Object list view
* Region navigation
* Descriptive tooltips

Users who find spatial navigation difficult should be able to use list view without losing functionality.

---

# 25. Keyboard Shortcuts

```text
Ctrl/Cmd + K        Command menu
Ctrl/Cmd + F        Search workspace
Ctrl/Cmd + Z        Undo
Ctrl/Cmd + Shift+Z  Redo
Ctrl/Cmd + C        Copy
Ctrl/Cmd + V        Paste
Ctrl/Cmd + D        Duplicate
Delete              Move to trash
Enter               Open selected object
Space + Drag        Pan canvas
+ / -                Zoom
0                    Fit all objects
F                    Focus selected region
N                    New note
U                    Upload file
G                    Group selected objects
Esc                  Close or deselect
```

Shortcuts must be discoverable through tooltips and menus.

---

# 26. Context Menus

## Object Context Menu

```text
Open
Download
Keep on device
Connect
Add to region
Rename
Duplicate
Version history
Export
Move to trash
```

## Scatterfield Context Menu

```text
Add note
Upload file
Paste
Create region
Fit to content
Scatterfield settings
```

Less common actions should appear below a divider or inside a secondary menu.

---

# 27. Empty States

## Empty Workspace

```text
This workspace is empty

Drop files, paste a link, or double-click to add a note.
```

## No Search Results

```text
Nothing matched “backend draft”

Try another phrase or search all workspaces.
```

## No Offline Files

```text
No files are stored offline

Choose “Keep on this device” from any file.
```

## No Connected Devices

```text
Your other devices will appear here

Connect a phone, tablet, or computer.
```

Every empty state should include one clear action.

---

# 28. Loading States

The application should:

* Load canvas metadata before large files
* Show object placeholders in correct positions
* Use skeleton previews
* Allow panning while content loads
* Load low-resolution thumbnails first
* Avoid full-screen spinners after authentication

---

# 29. Error Message Standard

Every user-facing error should answer:

1. What happened?
2. Is the user’s content safe?
3. What can the user do?

Example:

```text
This file could not be downloaded.

The cloud copy is safe.
Check your connection and try again.
```

---

# 30. MVP Scope

The first public MVP should include:

1. User authentication
2. Device registration
3. Multiple workspaces
4. Infinite canvas
5. Text notes
6. Image objects
7. Link objects
8. Arbitrary file objects
9. Drag-and-drop upload
10. File previews
11. Object movement and resizing
12. Connections
13. Regions
14. Cross-device metadata sync
15. Cross-device file access
16. Chunked uploads
17. Resumable downloads
18. Offline editing
19. Search by file name and note text
20. Trash and restore
21. Basic version history
22. Sync status
23. Desktop application
24. Basic mobile access and capture
25. Device availability controls

---

# 31. MVP Exclusions

The MVP should exclude:

* Real-time multiplayer
* Public workspaces
* AI organization
* Semantic search
* OCR
* Peer-to-peer transfers
* Search inside archives
* Git integration
* Advanced permissions
* Team billing
* Browser extensions
* File comments
* Full end-to-end encryption
* Extensive theme customization
* Complex connection styling

---

# 32. MVP Success Criteria

The MVP is successful when a user can:

1. Add a file on one device.
2. See the object appear on another device.
3. Download the file from a different network.
4. Edit a workspace offline.
5. Reconnect and synchronize without losing changes.
6. Search for an object and navigate directly to it.
7. Visually organize a project without requiring folders.
8. Make a file available on a selected device.
9. Recover deleted content.
10. Restore an earlier file version.
11. Understand the status of every upload and download.
12. Use the main workflow without reading documentation.

The defining MVP moment is:

> A user drops a file onto their laptop canvas, opens the same canvas on their phone from another network, taps the file, and accesses it without manually sending or uploading it again.

---

# 33. Product Metrics

## 33.1 Activation

* Users who create a workspace
* Users who add a first object
* Users who upload a first file
* Users who connect a second device
* Users who complete a cross-device download

## 33.2 Engagement

* Weekly active users
* Workspaces opened per week
* Objects created
* Files uploaded
* Device transfers
* Search usage
* Connections created
* Regions created
* Offline sessions

## 33.3 Reliability

* Successful synchronization rate
* Upload completion rate
* Download completion rate
* Transfer resume success rate
* File integrity failure rate
* Conflict rate
* Average sync latency
* Crash-free session rate

## 33.4 Retention

* Day 1 retention
* Day 7 retention
* Day 30 retention
* Multi-device retention
* Workspace revisit rate
* Percentage of users using Scatterfield as a recurring transfer method

---

# 34. Monetization

## 34.1 Free Plan

Possible limits:

* 5 GB storage
* Three devices
* Five workspaces
* 30-day version history
* Standard file-size limit

## 34.2 Pro Plan

Possible features:

* 100 GB or more storage
* Unlimited devices
* Unlimited workspaces
* Longer version history
* Larger uploads
* Advanced search
* Priority sync
* Automatic offline rules
* Encrypted workspace options

## 34.3 Team Plan

Future features:

* Shared workspaces
* Roles
* Permissions
* Team storage
* Audit logs
* Administrative controls
* Central billing
* Workspace templates

---

# 35. Development Phases

## Phase 1: Local Scatterfield Foundation

Build:

* Infinite canvas
* Workspace creation
* Text objects
* Image objects
* Generic file objects
* Object movement
* Resizing
* Local persistence
* Basic regions

## Phase 2: Cloud File Storage

Build:

* Authentication
* Object storage
* File upload
* File download
* Metadata database
* Integrity verification
* Upload progress
* Signed URLs

## Phase 3: Cross-Device Synchronization

Build:

* Device registration
* WebSocket sync
* Operation log
* Offline queue
* Sync checkpoints
* Conflict handling
* Device status

## Phase 4: Organization and Discovery

Build:

* Connections
* Groups
* Regions
* Search
* Tags
* Minimap
* Jump-to-object
* List view

## Phase 5: Reliability

Build:

* Resumable uploads
* Resumable downloads
* Version history
* Trash
* Restore
* Retry logic
* Diagnostics
* Failure recovery

## Phase 6: Mobile and Device Inbox

Build:

* Mobile application
* Mobile share sheet
* Camera capture
* Document scanning
* Device inboxes
* Offline file controls
* Push notifications

## Phase 7: Collaboration and Intelligence

Potential additions:

* Shared workspaces
* Multiplayer editing
* Comments
* Mentions
* AI search
* Suggested connections
* Automated grouping
* Peer-to-peer transfer
* Browser extension
* Automation rules

---

# 36. Future Features

## 36.1 Peer-to-Peer Transfer

When devices are available, Scatterfield may establish a direct encrypted connection using WebRTC or a similar protocol.

The backend would still manage:

* Authentication
* Device discovery
* Authorization
* Signaling
* Sync state

This reduces cloud bandwidth while preserving internet-based accessibility.

## 36.2 AI Capabilities

Potential AI features:

* Suggested tags
* Suggested connections
* Automatic grouping
* Workspace summaries
* File summarization
* Semantic search
* Duplicate project detection
* Layout suggestions
* Question answering

AI should not move or modify content without permission.

## 36.3 Smart Previews

Future previews:

* ZIP file trees
* Repository summaries
* Dataset previews
* Office document previews
* 3D model viewers
* Audio transcription
* PDF page extraction

## 36.4 Automation

Possible rules:

* Keep all files tagged `important` on laptop
* Download new PDFs to tablet
* Move screenshots to a selected region
* Archive versions older than 90 days
* Mirror a selected operating-system folder
* Notify when a transfer finishes

---

# 37. Key Risks

## 37.1 Storage and Bandwidth Cost

Large files may create significant costs.

Mitigations:

* User-level deduplication
* Storage limits
* Paid tiers
* Efficient previews
* Compression where appropriate
* Future peer-to-peer transfer
* Local cache controls

## 37.2 Synchronization Complexity

Offline and multi-device editing may create difficult conflicts.

Mitigations:

* CRDTs for text
* Idempotent operation logs
* Version preservation
* Tombstones
* Extensive simulations
* Clear conflict UI

## 37.3 Scatterfield Performance

Large workspaces may become slow.

Mitigations:

* Viewport virtualization
* Spatial indexing
* Thumbnail rendering
* Progressive loading
* Object clustering
* GPU-assisted rendering where useful
* Background workers

## 37.4 Product Complexity

Combining canvas, storage, and synchronization may overwhelm users.

Mitigations:

* Short onboarding
* Strong defaults
* Progressive disclosure
* Contextual controls
* Templates
* Hidden advanced settings
* Consistent interaction rules

## 37.5 User Trust

A lost or corrupted file could permanently damage trust.

Mitigations:

* Hash verification
* Version history
* Durable upload state
* Redundant storage
* Recovery tools
* Clear sync indicators
* End-to-end transfer tests

## 37.6 Security

Arbitrary files and preview generation create security risks.

Mitigations:

* Sandboxed preview workers
* Malware scanning
* No automatic execution
* Signed URLs
* Strict access checks
* Rate limits
* Isolated processing

---

# 38. Recommended Product Decisions

For the initial implementation:

* Prioritize desktop first.
* Use Tauri and React.
* Use tldraw or React Flow for the first canvas implementation.
* Use SQLite locally.
* Use cloud-backed internet synchronization.
* Keep files cloud-only on secondary devices until requested.
* Use regions as the main visual organization method.
* Retain optional folder objects for familiarity.
* Use Yjs for text synchronization.
* Use a custom operation log for canvas metadata.
* Use per-user deduplication.
* Delay peer-to-peer transfer until cloud synchronization is reliable.
* Delay multiplayer collaboration.
* Delay end-to-end encryption unless privacy becomes the main positioning.
* Support arbitrary file types from the beginning.
* Prioritize sync reliability over advanced customization.
* Keep the inspector closed by default.
* Make drag-and-drop, search, and device availability the main product interactions.

---

# 39. Open Product Decisions

The following decisions should be finalized before development begins:

1. Whether the first canvas engine will be tldraw or React Flow.
2. Whether folders are real hierarchy objects or only visual objects.
3. Maximum free storage.
4. Maximum file size.
5. How much content is cached automatically.
6. Whether workspace exports contain all original files by default.
7. Whether Markdown or rich text is the default note format.
8. Whether mobile launches with the MVP or immediately afterward.
9. Whether the device inbox appears directly on the canvas or only in the sidebar by default.
10. Whether storage is hosted on Cloudflare R2 or Amazon S3.
11. Whether the first backend is FastAPI, Go, or Rust.
12. Whether deleted content remains recoverable for 30 days.
13. Whether replacing a file automatically updates its display name.
14. Whether workspace templates are included at launch.
15. Whether multiple separate canvases can exist inside one workspace.

---

# 40. Final Product Definition

Scatterfield is a desktop-first, local-first infinite workspace where users can place notes, images, links, folders, ZIP files, PDFs, videos, code, and arbitrary files.

Objects can be arranged, connected, grouped, searched, versioned, and accessed across devices.

Devices do not need to share a network. Scatterfield uses a cloud-backed synchronization system that safely transfers metadata and files while preserving offline functionality.

The interface should feel intuitive because every action behaves predictably:

* Drag to add, move, organize, or send
* Double-click to create or open
* Select to reveal actions
* Search to instantly navigate
* Drop into a device to make a file available there
* Delete without permanent loss
* Continue working without internet
* Always know whether content is safe and synchronized

The product should feel less like a cloud drive and more like a visual operating system for a user’s projects, files, notes, and devices.

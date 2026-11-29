// The inputs of the MCP tools the session had connected when this mod
// was last saved, from each server's tools/list inputSchema.
// Merges into the engine's ToolCallInput (types/ McpToolInputs) so
// `e.tool === "mcp__<server>__<tool>"` narrows to the tool's arguments.
// Written again at a save of the mod with a server connected.
export {}
declare module 'claude-code' {
  interface McpToolInputs {
    /** Create a doc, or apply several operations to one doc atomically. */
    mcp__claude_ai_Claude_Docs__batch: {
      batch?: unknown[]
      container?: {
        kind: string
        id?: string
        create?: {}
      }
      verbose?: boolean
      opId?: string
    }
    /** Create one object in a doc: a tab, its contents, a comment, an upload record. */
    mcp__claude_ai_Claude_Docs__create: {
      object: "file" | "node" | "utterance" | "enum" | "blob"
      engine?: string
      payload: {} | string
      container?: {
        kind: string
        id: string
        version?: string
      }
      verbose?: boolean
      opId?: string
      artifact?: string
    }
    /** Delete a tab, a comment, or a whole doc (restorable, unlike the app's Delete). A doc keeps at least one tab (deleting its last refuses `last_tab`): to start over, rewrite that tab's contents with `update`, never delete and recreate the tab. Delete a whole doc only when the user has asked to delete that doc. */
    mcp__claude_ai_Claude_Docs__delete: {
      ref: {
        object: "project" | "file" | "node" | "utterance"
        id: string
      }
      engine?: string
      container?: {
        kind: string
        id: string
        version?: string
      }
      payload?: {} | string
      verbose?: boolean
      opId?: string
    }
    /** Export one tab inline as base64: pdf, docx, html, text, markdown or notion (Notion-flavored markdown, what notion-create-pages takes). To just keep the file in the doc's files, create a blob {from: {object: "file", id}, format} instead (no large result). */
    mcp__claude_ai_Claude_Docs__export: {
      container: {
        kind: string
        id: string
        version?: string
      }
      file: string
      format: "markdown" | "text" | "html" | "docx" | "pdf" | "notion"
      paper?: "letter" | "a4"
      maxBytes?: number
      /** "fit": send it only when a refusal offers it or a docx's notes say `(file too large to deliver)`, and only where you have a shell or file tools (your client then saves the large result as a file). The file may keep the pictures that fit. `data.notes` counts those left out: tell the user how many. Those counts come first, in the result's first 2,000 characters. */
      pictures?: "fit"
    }
    /** Docs guides: topic.instructions repeats the server instructions. Read it only if your client dropped them. Also topic.<name>, refusal.<code>. After a doc's birth → ["topic.index"]. */
    mcp__claude_ai_Claude_Docs__guide: {
      /** topic.<name> (instructions, index, editing, tabs, comments, charts, chart-definition, diagram, uploads, sharing, skill) or refusal.<code>; several per call is fine. */
      items?: unknown[]
    }
    /** List a tab's or a doc's comment history (threads, replies, resolves). */
    mcp__claude_ai_Claude_Docs__query: {
      container?: {
        kind: string
        id: string
        version?: string
      }
      object?: "utterance"
      payload?: {} | string
    }
    /** Read a doc (lists its tabs), a tab's contents, or a comment. A claude.ai/[code/]artifact/[<title>-]<id> link → `ref {"object":"project","id":"<id>"}` first; reads inside it take `container {"kind":"project","id":"<id>"}`. */
    mcp__claude_ai_Claude_Docs__read: {
      ref: {
        object: "project" | "file" | "node" | "utterance" | "enum" | "blob"
        id: string
      }
      engine?: string
      container?: {
        kind: string
        id: string
        version?: string
      }
      payload?: {} | string
    }
    /** Edit a tab's contents, rename a doc or tab, or change a stored value. Rename a doc only when asked to, not to change a link's text. It may be one the given doc links to: read its tabs' text to see links. */
    mcp__claude_ai_Claude_Docs__update: {
      ref: {
        object: "project" | "file" | "node" | "utterance" | "enum"
        id: string
      }
      engine?: string
      payload: {} | string
      container?: {
        kind: string
        id: string
        version?: string
      }
      verbose?: boolean
      opId?: string
      answering?: string
    }
    /** Prefer `trash_message` or `mark_message_spam` instead. Adds a sensitive label (Trash or Spam) to a single message in the authenticated user's Gmail account. Use `apply_sensitive_message_label` when applying Trash or Spam to exactly 1 message. If the message belongs to a thread that should be labeled as a whole, prefer `trash_thread` or `mark_thread_spam`. To find the message ID, use the `get_thread` tool. To find the draft message ID, use tools like `list_drafts`. */
    mcp__claude_ai_Gmail__apply_sensitive_message_label: {
      /** Required. The sensitive label option to add. */
      labelOption: "LABEL_OPTION_UNSPECIFIED" | "TRASH" | "SPAM"
      /** Required. The ID of the message to add the label to. */
      messageId: string
    }
    /** Prefer `trash_thread` or `mark_thread_spam` instead. Adds a sensitive label (Trash or Spam) to a single thread in the authenticated user's Gmail account. This operation affects all messages currently in the thread. Use `apply_sensitive_thread_label` when applying Trash or Spam to exactly 1 thread. */
    mcp__claude_ai_Gmail__apply_sensitive_thread_label: {
      /** Required. The sensitive label option to add. */
      labelOption: "LABEL_OPTION_UNSPECIFIED" | "TRASH" | "SPAM"
      /** Required. The ID of the thread to add the label to. */
      threadId: string
    }
    /** Creates a new draft email in the authenticated user's Gmail account. This tool takes recipient addresses (`to`, `cc`, `bcc`), a `subject`, and body content as inputs. Plain text body content can be provided in `body` (do NOT format `body` with Markdown), and rich-text HTML content can be provided in `htmlBody` (use valid HTML tags for formatting; if both are provided, `body` serves as the plain-text alternative). If the draft is created as a reply to an existing message, the ID of the original message should be passed to the tool in the `replyToMessageId` field. Set `includeSignature` to true to append the user's configured Gmail web signature to the draft. Returns a Draft object with the `id`, `threadId`, and `viewUrl` fields populated. */
    mcp__claude_ai_Gmail__create_draft: {
      /** Optional. The attachments to include in the email. The combined size of attachments in the message cannot exceed 25MB. If you need to send files larger than 25MB, upload the file to Drive first and then insert the Drive link into `body` or `htmlBody`. */
      attachments?: Array<unknown /* $ref #/$defs/Attachment */>
      /** Optional. The blind carbon copy recipients of the email draft. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      bcc?: string[]
      /** Optional. The plain text body content of the email draft. Do NOT format this field with Markdown (such as headers `#`, bold `**`, bullet points `*`, or tables `|`). If formatted rich text is desired, use `htmlBody` instead. If `htmlBody` is also provided, this field is treated as the plain-text alternative. */
      body?: string
      /** Optional. The carbon copy recipients of the email draft. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      cc?: string[]
      /** Optional. The HTML content of the email draft. If provided, this will be used as the rich-text version of the email. Use this field (with valid HTML tags such as `p`, `b`, `ul`, `li`, `h1`) whenever rich text formatting is needed. */
      htmlBody?: string
      /** Optional. Whether to append the user's configured Gmail web signature to the draft. Defaults to false. */
      includeSignature?: boolean
      /** Optional. The ID of the message to reply to. If provided, this will be used as the reply-to message ID for the email draft, and the `body` and `htmlBody` will be appended to the original message body. */
      replyToMessageId?: string
      /** Optional. The subject line of the email. Defaults to empty if not provided. */
      subject?: string
      /** Optional. The primary recipients of the email draft. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      to?: string[]
    }
    /** Creates a new label in the authenticated user's Gmail account. Supports creating nested labels (sub-labels) using a forward slash (e.g., 'Projects/Alpha/Sprint-1'). By default, parent labels will be automatically created if they do not exist. */
    mcp__claude_ai_Gmail__create_label: {
      /** Optional. Whether to automatically create parent labels for nested labels (separated by `/`). Defaults to `true`. When set to `true`, missing parent labels in the hierarchy (e.g., `Projects` and `Projects/Alpha` for `Projects/Alpha/Sprint-1`) are created automatically. When set to `false`, parent label auto-creation is disabled. */
      autoCreateParentLabels?: boolean
      /** Deprecated: Do not use. Use `colorPreset` instead. Legacy field for raw text and background color hex strings. */
      color?: unknown /* $ref #/$defs/LabelColor */
      /** Optional. The color preset tile to assign to the new label. Select from predefined contrast-safe color options (e.g., LABEL_COLOR_PRESET_RED, LABEL_COLOR_PRESET_BLUE, LABEL_COLOR_PRESET_BLACK, LABEL_COLOR_PRESET_GREEN). If omitted, default label styling is applied. */
      colorPreset?: "LABEL_COLOR_PRESET_UNSPECIFIED" | "LABEL_COLOR_PRESET_BLACK" | "LABEL_COLOR_PRESET_DARK_GRAY" | "LABEL_COLOR_PRESET_GRAY" | "LABEL_COLOR_PRESET_LIGHT_GRAY" | "LABEL_COLOR_PRESET_WHITE" | "LABEL_COLOR_PRESET_RED" | "LABEL_COLOR_PRESET_ORANGE" | "LABEL_COLOR_PRESET_YELLOW" | "LABEL_COLOR_PRESET_GREEN" | "LABEL_COLOR_PRESET_MINT" | "LABEL_COLOR_PRESET_TEAL" | "LABEL_COLOR_PRESET_BLUE" | "LABEL_COLOR_PRESET_PURPLE" | "LABEL_COLOR_PRESET_PINK" | "LABEL_COLOR_PRESET_DARK_RED" | "LABEL_COLOR_PRESET_DARK_ORANGE" | "LABEL_COLOR_PRESET_DARK_GREEN" | "LABEL_COLOR_PRESET_DARK_BLUE" | "LABEL_COLOR_PRESET_DARK_PURPLE" | "LABEL_COLOR_PRESET_DARK_PINK" | "LABEL_COLOR_PRESET_BROWN"
      /** Required. The display name of the label to create. Supports nested label hierarchy using `/` (e.g., `Projects/Alpha/Sprint-1`). */
      displayName: string
      /** Optional. The visibility of the label in the label list in the Gmail web interface. Defaults to `LABEL_SHOW`. */
      labelListVisibility?: "LABEL_LIST_VISIBILITY_UNSPECIFIED" | "LABEL_SHOW" | "LABEL_SHOW_IF_UNREAD" | "LABEL_HIDE"
      /** Optional. The visibility of messages with this label in the message list in the Gmail web interface. Defaults to `SHOW`. */
      messageListVisibility?: "MESSAGE_LIST_VISIBILITY_UNSPECIFIED" | "SHOW" | "HIDE"
    }
    /** Gets the file of an email attachment, such as a PDF, to read or save it. This tool is provided by Anthropic, not by Google: Anthropic reads the attachment from Gmail's API with this Gmail connection. Give the email's messageId, and the attachmentId and filename that get_message or get_thread listed for the attachment. Attachments over 12 MB are refused. That limit is on the file itself, and a size get_message or get_thread lists can be about a third larger, so call this tool even if that size is over 12 MB. If the attachment can't be identified, the reply lists the email's attachments with a number for each; call again with attachmentIndex set to that number. */
    mcp__claude_ai_Gmail__download_gmail_attachment: {
      /** The email's ID, as search_threads, get_thread or get_message gave it. */
      messageId: string
      /** The attachment's ID, as get_message or get_thread listed it. */
      attachmentId?: string
      /** The attachment's file name, as get_message or get_thread listed it. */
      filename?: string
      /** The attachment's MIME type, as get_message or get_thread listed it. */
      mimeType?: string
      /** The attachment's number in this tool's own list of the email's attachments. Only needed when a reply of this tool asks for it. */
      attachmentIndex?: number
    }
    /** Forwards a specific email message in the authenticated user's Gmail account. Optional comments can be added before the forwarded message using `forwardText` for plain text (do NOT format with Markdown) or `htmlBody` for rich HTML. Additional attachments can be included via the `attachments` field (in addition to any attachments on the original message), but the combined size cannot exceed 25MB. Set `includeSignature` to true to append the user's configured Gmail web signature to the forwarded message. Returns a Message object with the `id`, `threadId`, `originalMessageId`, and `viewUrl` (if available) fields populated. */
    mcp__claude_ai_Gmail__forward: {
      /** Optional. New attachments to include in the forwarded email, in addition to any attachments already present on the original message. The combined size of attachments in the message cannot exceed 25MB. If you need to send files larger than 25MB, upload the file to Drive first and then insert the Drive link into `forwardText` or `htmlBody`. */
      attachments?: Array<unknown /* $ref #/$defs/Attachment */>
      /** Optional. The blind carbon copy recipients of the email. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      bcc?: string[]
      /** Optional. The carbon copy recipients of the email. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      cc?: string[]
      /** Optional. Plain text comments to add before the forwarded message. Do NOT format this field with Markdown (such as headers `#`, bold `**`, bullet points `*`, or tables `|`). If formatted rich text is desired, use `htmlBody` instead. If `htmlBody` is also provided, this field is treated as the plain-text alternative. */
      forwardText?: string
      /** Optional. The HTML content of the comments to add before the forwarded message. If provided, this will be used as the rich-text version of the forward comments. Use this field (with valid HTML tags such as `p`, `b`, `ul`, `li`, `h1`) whenever rich text formatting is needed. */
      htmlBody?: string
      /** Optional. Whether to append the user's configured Gmail web signature to the forwarded message. Defaults to false. */
      includeSignature?: boolean
      /** Required. The unique identifier of the message to forward. A specific `messageId` is required to forward, which can be obtained by retrieving the thread via `get_thread`. */
      messageId: string
      /** Optional. The primary recipients of the email. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      to?: string[]
    }
    /** Retrieves a specific draft email from the authenticated user's Gmail account by ID, including its `viewUrl` for viewing and editing in the Gmail Web UI. The optional `messageFormat` parameter controls the format of the draft returned. By default (or with `PLAIN_TEXT`), it returns the plain text body without the HTML body. Use `MINIMAL` to return snippet and key headers, `METADATA_ONLY` to exclude snippet, subject, and body, `FULL_CONTENT` for the complete draft including the HTML body, or `RAW` for the raw MIME message content. */
    mcp__claude_ai_Gmail__get_draft: {
      /** Required. The unique identifier of the draft to fetch. */
      draftId: string
      /** Optional. Specifies the format of the draft returned. Defaults to `PLAIN_TEXT`. */
      messageFormat?: "MESSAGE_FORMAT_UNSPECIFIED" | "MINIMAL" | "FULL_CONTENT" | "METADATA_ONLY" | "PLAIN_TEXT" | "RAW"
    }
    /** ATTACHMENTS: this tool gives an attachment's name, not its contents, so if the person needs what it says or the file itself, call Anthropic's download_gmail_attachment tool. Retrieves a specific email message from the authenticated user's Gmail account by its unique message ID, including its `viewUrl`. Use this tool to inspect a single, individual email when you already know its message ID. If the user wants to read a specific email in detail, check the exact wording of a message, or examine attachment metadata for a single email, this is the right tool. It is not suitable for retrieving entire conversations or viewing back-and-forth discussion threads; use the 'get_thread' tool instead. Note: This tool does not support retrieving draft messages. To view drafts, use the 'list_drafts' tool instead. Key indicators include if the user asks for the full content of a specific message ID returned by a previous search, or if the query asks to inspect a specific individual email rather than an entire thread. Example user prompts are: "Get the full text of message ID 18f123456789abcd.", "Read the latest message in that thread from Alice.", and "What are the attachment names in the email I just received from HR?" The optional `messageFormat` parameter controls the format of the message returned. By default (or with `PLAIN_TEXT`), it returns the plain text body without the HTML body. Use `FULL_CONTENT` only when the HTML body is needed. Use `MINIMAL` to include only subject and snippet (excluding body). Use `METADATA_ONLY` to include only basic metadata (message ID, thread ID, viewUrl, labels, timestamp, and size estimate). */
    mcp__claude_ai_Gmail__get_message: {
      /** Optional. Specifies the format of the message returned. Defaults to `PLAIN_TEXT`. Use `FULL_CONTENT` only when the HTML body is needed. */
      messageFormat?: "MESSAGE_FORMAT_UNSPECIFIED" | "MINIMAL" | "FULL_CONTENT" | "METADATA_ONLY" | "PLAIN_TEXT" | "RAW"
      /** Required. The unique identifier of the message to fetch. */
      messageId: string
    }
    /** ATTACHMENTS: this tool gives an attachment's name, not its contents, so if the person needs what it says or the file itself, call Anthropic's download_gmail_attachment tool. Retrieves a specific email thread from the authenticated user's Gmail account, including its `viewUrl` and a list of its messages (each with their own `viewUrl`). Note: This tool does not support retrieving drafts. Any draft messages within a thread are omitted. To view drafts, use the `list_drafts` tool instead. The optional `messageFormat` parameter controls the format of the messages returned. By default (or with `PLAIN_TEXT`), it returns the plain text body without the HTML body. Use `FULL_CONTENT` only when the HTML body is needed. Use `MINIMAL` to include only subject and snippet (excluding body). Use `METADATA_ONLY` to include only basic metadata (message ID, thread ID, viewUrl, labels, timestamp, and size estimate). */
    mcp__claude_ai_Gmail__get_thread: {
      /** Optional. Specifies the format of the messages returned within the thread. Defaults to `PLAIN_TEXT`. Use `FULL_CONTENT` only when the HTML body is needed. Note: `MINIMAL` format returns `id`, `snippet`, `subject`, `sender`, `toRecipients`, `ccRecipients`, `bccRecipients`, `date`, `labelIds`, `viewUrl` (if applicable). `METADATA_ONLY` format returns `id`, `sender`, `toRecipients`, `ccRecipients`, `bccRecipients`, `date`, `labelIds`, `viewUrl` (if applicable). `FULL_CONTENT` returns `id`, `snippet`, `subject`, `sender`, `toRecipients`, `ccRecipients`, `bccRecipients`, `date`, `labelIds`, `attachmentIds`, `plaintextBody`, `htmlBody`, `attachments`, `viewUrl` (if applicable). `PLAIN_TEXT` returns `id`, `snippet`, `subject`, `sender`, `toRecipients`, `ccRecipients`, `bccRecipients`, `date`, `labelIds`, `attachmentIds`, `plaintextBody`, `attachments`, `viewUrl` (if applicable, without `htmlBody`). */
      messageFormat?: "MESSAGE_FORMAT_UNSPECIFIED" | "MINIMAL" | "FULL_CONTENT" | "METADATA_ONLY" | "PLAIN_TEXT"
      /** Required. The unique identifier of the thread to fetch. */
      threadId: string
    }
    /** Adds one or more labels to a specific message in the authenticated user's Gmail account. To find the message ID, use the `get_thread` tool. If unsure of a user label's ID, use the `list_labels` tool first to discover available labels and their IDs. To move a message to a different inbox category tab, add the target `CATEGORY_*` label (e.g. `CATEGORY_PERSONAL` for Primary); Gmail automatically removes the previous category. To move a specific message to Trash or mark it as Spam, please use the `trash_message` or `mark_message_spam` tool instead. */
    mcp__claude_ai_Gmail__label_message: {
      /** Required. The IDs of the labels to add. Can be a system label ID (e.g., `INBOX`, `STARRED`, `UNREAD`, `IMPORTANT`) or a user-defined label ID. The tool accepts `labelIds` and not label names. Use the `list_labels` tool to get the corresponding label id to a display name for user-defined labels. */
      labelIds: string[]
      /** Required. The ID of the message to add the labels to. */
      messageId: string
    }
    /** Adds labels to an entire thread in the authenticated user's Gmail account. This operation affects all messages currently in the thread and any future messages added to it. If unsure of a user label's ID, use the `list_labels` tool first to discover available labels and their IDs. To move a thread to a different inbox category tab, add the target `CATEGORY_*` label (e.g. `CATEGORY_PERSONAL` for Primary); Gmail automatically removes the previous category. To move a thread to Trash or mark it as Spam, please use the `trash_thread` or `mark_thread_spam` tool instead. */
    mcp__claude_ai_Gmail__label_thread: {
      /** Required. The unique identifiers of the labels to add. Can be a system label ID (e.g., `INBOX`, `STARRED`, `UNREAD`, `IMPORTANT`) or a user-defined label ID. The tool accepts `labelIds` and not label names. Use the `list_labels` tool to get the corresponding label id to a display name for user-defined labels. */
      labelIds: string[]
      /** Required. The unique identifier of the thread to add labels to. */
      threadId: string
    }
    /** Lists draft emails from the authenticated user's Gmail account, optionally filtered by a query string. Note: An empty JSON object `{}` represents zero matching items, not an error. */
    mcp__claude_ai_Gmail__list_drafts: {
      /** Optional. The maximum number of drafts to return. If unspecified, defaults to 20. The maximum allowed value is 50. */
      pageSize?: number
      /** Optional. A token received from a previous `list_drafts` call to retrieve the next page of results. Leave empty to fetch the first page. This is primarily used for pagination to continue fetching results from where the previous `ListDraft` call left off, especially when the number of drafts matching the query exceeds the `pageSize` limit. */
      pageToken?: string
      /** Optional. A query string to filter the drafts. Natural language queries must be pre-converted into Gmail compatible syntax queries to use this tool. If omitted, all drafts (excluding spam and trash by default) are listed. The tool inherently only searches for drafts. Supported Operators by Category: Sender & Recipient: - `from:EMAIL` - Sent from a specific person. - `to:EMAIL` - Sent to a specific person. - `cc:EMAIL` - Specific people in Cc. - `bcc:EMAIL` - Specific people in Bcc. - `deliveredto:EMAIL` - Delivered to a specific address. - `list:EMAIL` - From a specific mailing list. Time & Date: - `after:YYYY/MM/DD` / `newer:YYYY/MM/DD` - Received after a date (evaluates against midnight 00:00:00 of that day, inclusive). - `before:YYYY/MM/DD` / `older:YYYY/MM/DD` - Received before a date (evaluates against midnight 00:00:00 of that day, exclusive; excludes that day). To search through a specific day D (or for a single day D), set `before:` to the day after (for example, `after:2026/02/01 before:2026/02/02` for Feb 1, or `after:2026/02/01 before:2026/02/06` for Feb 1-5). - `older_than:DURATION` - Older than a duration (for example, `1y`, `2d`). - `newer_than:DURATION` - Newer than a duration. Content: - `subject:WORDS` - Words in the subject line. - `has:TYPE` - Has specific content types (attachment, drive, youtube, document). - `filename:NAME` - Attachment with a specific name or type. - `"PHRASE"` - Search for an exact word or phrase. (for example, `"holiday"`, `"holiday vacation"`). - `+WORD` - Match a word exactly. (for example, `+holiday`, `+unicorn`) - `rfc822msgid:ID` - Specific message ID header. - `AROUND N` - Find words near each other (for example, `holiday AROUND 10 vacation`). Labels & Categories: - `label:NAME` - Under a specific label, matched by its display name (the `name` from `list_labels`), for example `label:wins`. Label IDs such as `Label_123` match nothing. Quote a name that contains spaces (`label:"Board Prep"`) or replace its spaces and `/` with `-` (`label:board-prep`). - `category:NAME` - In a category (primary, social, promotions, updates, forums, reservations, purchases). - `in:LABEL` - Search in specific labels (archive, snoozed, trash, sent, inbox, important, starred). For example, `in:trash`, `in:inbox`. Note: Drafts, archived, and sent messages are included by default; use `-in:draft`, `-in:archive`, and `-in:sent` to exclude them. Use `in:inbox` to restrict search to the inbox only. - `has:userlabels` - Has any user labels. - `has:nouserlabels` - Does not have any user labels. - `has:*-star` - Specific star colors (if enabled, for example, `has:yellow-star`). Status: - `is:STATUS` - Search by status (important, starred, unread, read, muted). Size: - `size:BYTES` - Specific size in bytes. - `larger:SIZE` / `smaller:SIZE` - Larger or smaller than a size (for example, `10M` for 10 MB). Logic & Grouping: - `AND` - Match all criteria (default behavior). - `OR` or `{ }` - Match one or more criteria (for example, `from:amy OR from:david`, `{from:amy from:david}`). - `-` (minus) - Exclude criteria (for example, `-movie`). - `( )` - Group multiple search terms (for example, `subject:(dinner film)`). Examples: - `subject:OneMCP Update` - `from:gduser1@workspacesamples.dev` - `to:gduser2@workspacesamples.dev AND newer_than:7d` - `project proposal has:attachment` - `is:unread` A space or a dash (`-`) separates numbers, while a dot (`.`) is treated as a decimal. For example, `01.2047-100` is considered two numbers: `01.2047` and `100`. To search for hyphenated or dotted identifiers (such as order numbers, tracking IDs, or invoice codes like `INV-12345`), enclose them in double quotes (e.g., `"INV-12345"` or `"01.2047-100"`) so the dash is not interpreted as a negation operator and exact phrase matching is preserved. Note: If we want to ensure all drafts for the query are returned, we can paginate the results by making repeated calls to the tool until the response contains an empty list of drafts. */
      query?: string
      /** Optional. Controls the fields populated for drafts in the draft list. Defaults to returning metadata only (`id`, `threadId`, `toRecipients`, `ccRecipients`, `bccRecipients`, `date`). Set to `DRAFT_VIEW_FULL` to include `subject` and `plaintextBody` content. */
      view?: "DRAFT_VIEW_UNSPECIFIED" | "DRAFT_VIEW_METADATA_ONLY" | "DRAFT_VIEW_FULL"
    }
    /** Lists all labels available in the authenticated user's Gmail account. Use this tool to discover the `labelId` and display `name` of each label in `labels` before calling `label_thread`, `unlabel_thread`, `label_message`, or `unlabel_message`. Note: the system labels, `DRAFT` and `SENT`, cannot be set on messages and are read only. Inbox category tabs are represented by system labels: `CATEGORY_PERSONAL` (Primary), `CATEGORY_SOCIAL` (Social), `CATEGORY_PROMOTIONS` (Promotions), `CATEGORY_UPDATES` (Updates), and `CATEGORY_FORUMS` (Forums). A message has at most one category: adding a category label moves the message to that tab and automatically removes its previous category, and removing a category label without adding another moves the message to Primary. Note: An empty JSON object `{}` represents zero matching items, not an error. */
    mcp__claude_ai_Gmail__list_labels: {}
    /** Marks a specific message as Spam in the authenticated user's Gmail account. To find the message ID, use the `get_thread` tool. */
    mcp__claude_ai_Gmail__mark_message_spam: {
      /** Required. The ID of the message to mark as Spam. */
      messageId: string
    }
    /** Marks an entire thread as Spam in the authenticated user's Gmail account. This operation affects all messages currently in the thread. Use `mark_thread_spam` when marking a thread as spam, even if it currently contains only 1 message. Marking spam at the thread level ensures all current messages in the thread are marked as Spam. */
    mcp__claude_ai_Gmail__mark_thread_spam: {
      /** Required. The ID of the thread to mark as Spam. */
      threadId: string
    }
    /** Replies to a specific email message in the authenticated user's Gmail account. Supports replying to only the sender or to all recipients (reply-all) via the `replyAll` parameter. Requires the `messageId` of the message to reply to. Plain text body content can be provided in `body` (do NOT format `body` with Markdown), and rich-text HTML content in `htmlBody` (use valid HTML tags). If `htmlBody` is not provided, then `body` is required. If `body` is not provided, then `htmlBody` is required. Attachments can be included via the `attachments` field, but the combined size cannot exceed 25MB. Set `includeSignature` to true to append the user's configured Gmail web signature to the reply. To reply to an existing thread, retrieve the thread via `get_thread` first to find the `messageId` of the latest message in that thread. Returns a Message object with the `id`, `threadId`, and `viewUrl` (if available) fields populated. */
    mcp__claude_ai_Gmail__reply: {
      /** Optional. The attachments to include in the email reply. The combined size of attachments in the message cannot exceed 25MB. If you need to send files larger than 25MB, upload the file to Drive first and then insert the Drive link into `body` or `htmlBody`. */
      attachments?: Array<unknown /* $ref #/$defs/Attachment */>
      /** Optional. The blind carbon copy recipients of the email reply. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      bcc?: string[]
      /** Optional. The plain text body content of the reply. Do NOT format this field with Markdown (such as headers `#`, bold `**`, bullet points `*`, or tables `|`). If formatted rich text is desired, use `htmlBody` instead. If `htmlBody` is also provided, this field is treated as the plain-text alternative. If `htmlBody` is not provided, then `body` is required. */
      body?: string
      /** Optional. The carbon copy recipients of the email reply. If specified, overrides the default CC recipients. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      cc?: string[]
      /** Optional. The HTML content of the reply. If provided, this will be used as the rich-text version of the email. Use this field (with valid HTML tags such as `p`, `b`, `ul`, `li`, `h1`) whenever rich text formatting is needed. If `body` is not provided, then `htmlBody` is required. */
      htmlBody?: string
      /** Optional. Whether to append the user's configured Gmail web signature to the reply. Defaults to false. */
      includeSignature?: boolean
      /** Required. The unique identifier of the message to reply to. If you want to reply to an existing thread, first retrieve the thread via `get_thread` to find the `messageId` of the last message in the thread. Pass that `messageId` here to ensure proper threading. */
      messageId: string
      /** Optional. Whether to reply to all recipients. Defaults to false. */
      replyAll?: boolean
      /** Optional. The primary recipients of the email reply. If specified, overrides the default reply recipients. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      to?: string[]
    }
    /** Lists email threads from the authenticated user's Gmail account. This tool can filter threads based on a query string and supports pagination. It returns a list of threads, each with its thread `id`, `messageCount` (total messages in the thread), `viewUrl`, and a subset of up to 5 related messages (each with its own message `id`, `viewUrl`, `sender`, recipients, `date`, and `labelIds`). Use this tool to find thread `id`s matching a query before reading full threads or performing actions on matching emails or threads. The `view` parameter controls which additional fields are populated in the returned message subset. By default (or with `THREAD_VIEW_MINIMAL`), it includes `subject` and `snippet`. Use `THREAD_VIEW_METADATA_ONLY` to exclude `subject` and `snippet`, `THREAD_VIEW_SUMMARY` to return `THREAD_VIEW_MINIMAL` fields with only the most recent message per thread, or `THREAD_VIEW_IDS_ONLY` to return only `id` on each thread without fetching per-thread message metadata. Full message bodies, attachment metadata, and messages beyond the 5-message subset are not returned by this tool; use the 'get_thread' tool with a thread ID to retrieve all messages (and their message IDs) in a thread or to fetch full message bodies. Threads with excluded criteria may still appear in the results. This occurs because Gmail identifies matching messages first. For example, if you search for -is:starred, Gmail will find an entire thread if it contains at least one unstarred message, even if other emails in that same conversation are starred. To list threads in a specific inbox category tab, use the `category:` operator with `primary`, `social`, `promotions`, `updates`, or `forums` (e.g. `in:inbox category:promotions`). When filtering by date, `after:` and `before:` both evaluate against midnight (00:00:00) of the specified date (`after:` is inclusive, `before:` is exclusive). To search through a specific day D (or for a date range), set `before:` to the day after (e.g. `after:2026/02/01 before:2026/02/02` for Feb 1, or `after:2026/02/01 before:2026/02/06` for Feb 1–5). When searching for numbers, a space or dash (`-`) separates numbers while a dot (`.`) is treated as a decimal (e.g., `01.2047-100` is parsed as two numbers: `01.2047` and `100`). To search for hyphenated or dotted identifiers (such as order numbers, tracking IDs, or invoice codes like `INV-12345`), enclose them in double quotes (e.g. "INV-12345" or "01.2047-100") so the dash is not interpreted as a negation operator. Note: An empty JSON object `{}` represents zero matching items, not an error. */
    mcp__claude_ai_Gmail__search_threads: {
      /** Optional. Include threads from TRASH in the results. Defaults to false. */
      includeTrash?: boolean
      /** Optional. The maximum number of threads to return. If unspecified, defaults to 20. The maximum allowed value is 50. */
      pageSize?: number
      /** Optional. Page token to retrieve a specific page of results in the list. Leave empty to fetch the first page. This is primarily used for pagination to continue fetching results from where the previous `SearchThreads` call left off, especially when the number of threads matching the query exceeds the `pageSize` limit. */
      pageToken?: string
      /** Optional. A query string to filter the threads. Natural language queries must be pre-converted into Gmail syntax queries to use this tool. If omitted, all threads (excluding spam and trash by default) are listed. Supported Operators by Category: Sender & Recipient: - `from:EMAIL` - Sent from a specific person. - `to:EMAIL` - Sent to a specific person. - `cc:EMAIL` - Specific people in Cc. - `bcc:EMAIL` - Specific people in Bcc. - `deliveredto:EMAIL` - Delivered to a specific address. - `list:EMAIL` - From a specific mailing list. Time & Date: - `after:YYYY/MM/DD` / `newer:YYYY/MM/DD` - Received after a date (evaluates against midnight 00:00:00 of that day, inclusive). - `before:YYYY/MM/DD` / `older:YYYY/MM/DD` - Received before a date (evaluates against midnight 00:00:00 of that day, exclusive; excludes that day). To search through a specific day D (or for a single day D), set `before:` to the day after (for example, `after:2026/02/01 before:2026/02/02` for Feb 1, or `after:2026/02/01 before:2026/02/06` for Feb 1-5). - `older_than:DURATION` - Older than a duration (for example, `1y`, `2d`). - `newer_than:DURATION` - Newer than a duration. Content: - `subject:WORDS` - Words in the subject line. - `has:TYPE` - Has specific content types (attachment, drive, youtube, document). - `filename:NAME` - Attachment with a specific name or type. - `"PHRASE"` - Search for an exact word or phrase. (for example, `"holiday"`, `"holiday vacation"`). Note: Double quotes enforce strict contiguous phrase matching. For topic, discussion, or keyword queries, prefer unquoted keywords (e.g. `partner advertising` instead of `"partner advertising"`). - `+WORD` - Match a word exactly. (for example, `+holiday`, `+unicorn`) - `rfc822msgid:ID` - Specific message ID header. - `AROUND N` - Find words near each other (for example, `holiday AROUND 10 vacation`). Labels & Categories: - `label:NAME` - Under a specific label, matched by its display name (the `name` from `list_labels`), for example `label:wins`. Label IDs such as `Label_123` match nothing. Quote a name that contains spaces (`label:"Board Prep"`) or replace its spaces and `/` with `-` (`label:board-prep`). - `category:NAME` - In a category (primary, social, promotions, updates, forums, reservations, purchases). - `in:LABEL` - Search in specific labels (archive, snoozed, trash, sent, inbox). For example, `in:trash`, `in:inbox`. Note: Archived and sent messages are included by default; use `-in:archive` and `-in:sent` to exclude them. Drafts are always excluded. Use `in:inbox` to restrict search to the inbox only. - `has:userlabels` - Has any user labels. - `has:nouserlabels` - Does not have any user labels. - `has:*-star` - Specific star colors (if enabled, for example, `has:yellow-star`). - `in:sent` - Search in sent messages. - `in:anywhere` - Search across all folders, including Trash. Emails that are spam, confidential, encrypted, or suspicious are still filtered out for security. They are usually removed before the search runs and are then not counted in `omittedContent`, so a missing `omittedContent` does not mean that nothing was filtered. Status: - `is:STATUS` - Search by status (important, starred, unread, read, muted). Size: - `size:BYTES` - Specific size in bytes. - `larger:SIZE` / `smaller:SIZE` - Larger or smaller than a size (for example, `10M` for 10 MB). Logic & Grouping: - `AND` - Match all criteria (default behavior). - `OR` or `{ }` - Match one or more criteria (for example, `from:amy OR from:david`, `{from:amy from:david}`). - `-` (minus) - Exclude criteria (for example, `-movie`). - `( )` - Group multiple search terms (for example, `subject:(dinner film)`). Examples: - `subject:OneMCP Update` - `from:user@example.com` - `to:user2@example.com AND newer_than:7d` - `project proposal has:attachment` - `is:unread -in:sent` A space or a dash (`-`) separates numbers, while a dot (`.`) is treated as a decimal. For example, `01.2047-100` is considered two numbers: `01.2047` and `100`. To search for hyphenated or dotted identifiers (such as order numbers, tracking IDs, or invoice codes like `INV-12345`), enclose them in double quotes (e.g., `"INV-12345"` or `"01.2047-100"`) so the dash is not interpreted as a negation operator and exact phrase matching is preserved. To prevent overly strict queries, favor concise, keyword-based queries over long subject strings or full sentences. Avoid copying overly detailed subjects from the user prompt verbatim, as this often leads to search misses. Instead, extract the most unique keywords (e.g., subject:amazon \"delivery\" OR \"order\" instead of \"amazon order\"). Use boolean operators to broaden your search coverage. Use OR to search for synonyms or multiple potential senders, and use ( ) for grouping criteria. Note that whitespace between terms acts as an implicit AND. */
      query?: string
      /** Optional. Controls the fields populated for threads in the thread list. Defaults to `THREAD_VIEW_MINIMAL`. `THREAD_VIEW_MINIMAL` returns `id`, `snippet`, `subject`, `sender`, `toRecipients`, `ccRecipients`, `bccRecipients`, `date`, `labelIds`, `viewUrl` (if applicable). `THREAD_VIEW_METADATA_ONLY` returns `id`, `sender`, `toRecipients`, `ccRecipients`, `bccRecipients`, `date`, `labelIds`, `viewUrl` (if applicable). `THREAD_VIEW_IDS_ONLY` returns only `id` on each `Thread` without fetching per-thread message metadata. `THREAD_VIEW_SUMMARY` returns `THREAD_VIEW_MINIMAL` fields with only the most recent message per thread (`messages` has at most 1 entry), plus `messageCount` and `viewUrl` on the thread. */
      view?: "THREAD_VIEW_UNSPECIFIED" | "THREAD_VIEW_METADATA_ONLY" | "THREAD_VIEW_MINIMAL" | "THREAD_VIEW_IDS_ONLY" | "THREAD_VIEW_SUMMARY"
    }
    /** Sends a new email message immediately from the authenticated user's Gmail account. To send an existing draft message, provide the `draftId`. To send a new message, provide recipients in `to`, `cc`, or `bcc`, a `subject`, and message content in `body` or `htmlBody` (plain text in `body`, rich HTML in `htmlBody`; do NOT format `body` with Markdown). To thread the message under an existing thread or conversation, provide `replyThreadId` (preferred for send-only clients) or `replyToMessageId`. If sending a new message, attachments can be included via the `attachments` field, but the combined size cannot exceed 25MB. Set `includeSignature` to true to append the user's configured Gmail web signature when sending a new message (ignored if `draftId` is provided). Returns a Message object with the `id`, `threadId`, and `viewUrl` (if available) fields populated (plus `labelIds` when `draftId` is provided). */
    mcp__claude_ai_Gmail__send_message: {
      /** Optional. The attachments to include in the email. The combined size of attachments in the message cannot exceed 25MB. If you need to send files larger than 25MB, upload the file to Drive first and then insert the Drive link into `body` or `htmlBody`. */
      attachments?: Array<unknown /* $ref #/$defs/Attachment */>
      /** Optional. The blind carbon copy recipients of the email. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      bcc?: string[]
      /** Optional. The plain text body content of the email. Do NOT format this field with Markdown (such as headers `#`, bold `**`, bullet points `*`, or tables `|`). If formatted rich text is desired, use `htmlBody` instead. If `htmlBody` is also provided, this field is treated as the plain-text alternative. */
      body?: string
      /** Optional. The carbon copy recipients of the email. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      cc?: string[]
      /** Optional. The unique identifier of an existing draft to send. If provided, the other fields (`to`, `cc`, `bcc`, `subject`, `body`, `htmlBody`) are ignored, and the specified draft is sent as is. */
      draftId?: string
      /** Optional. The HTML content of the email. If provided, this will be used as the rich-text version of the email. Use this field (with valid HTML tags such as `p`, `b`, `ul`, `li`, `h1`) whenever rich text formatting is needed. */
      htmlBody?: string
      /** Optional. Whether to append the user's configured Gmail web signature to the email. Ignored if `draftId` is provided. Defaults to false. */
      includeSignature?: boolean
      /** Optional. The unique identifier of the thread to send this message in. If provided, the sent message will be threaded under the specified thread. Compatible with all scopes including send-only (gmail.send). */
      replyThreadId?: string
      /** Optional. The unique identifier of the message to reply to. If provided, this message will be threaded in reply to the specified message. Note: Resolving a message by ID requires read permissions (e.g., 'gmail.modify' or 'gmail.compose'). If the caller only has send-only permissions ('gmail.send'), use `replyThreadId` instead. */
      replyToMessageId?: string
      /** Optional. The subject line of the email. */
      subject?: string
      /** Optional. The primary recipients of the email. Required if `draftId` is not provided. Each string MUST be a valid plain email address (e.g., "user@example.com"). */
      to?: string[]
    }
    /** Moves a specific message to the Trash (soft delete) in the authenticated user's Gmail account. This is the default tool (along with `trash_thread`) when a user asks to 'delete', 'remove', or 'get rid of' a message without explicitly requesting permanent, irreversible deletion. Use `trash_message` when targeting a specific message within a thread. To trash an entire thread or a single-message thread, prefer `trash_thread`. To find the message ID, use the `get_thread` tool. To find the draft message ID, use tools like `list_drafts`. */
    mcp__claude_ai_Gmail__trash_message: {
      /** Required. The ID of the message to move to Trash. */
      messageId: string
    }
    /** Moves an entire thread to the Trash (soft delete) in the authenticated user's Gmail account. This operation affects all messages currently in the thread. This is the default tool (along with `trash_message`) when a user asks to 'delete', 'remove', or 'get rid of' an email or thread without explicitly requesting permanent, irreversible deletion. Use `trash_thread` when trashing a thread, even if it currently contains only 1 message. Trashing at the thread level ensures all current messages in the thread are moved to Trash. */
    mcp__claude_ai_Gmail__trash_thread: {
      /** Required. The ID of the thread to move to Trash. */
      threadId: string
    }
    /** Removes one or more labels from a specific message in the authenticated user's Gmail account. To find the message ID, use the `get_thread` tool. If unsure of a user label's ID, use the `list_labels` tool first to discover available labels and their IDs. */
    mcp__claude_ai_Gmail__unlabel_message: {
      /** Required. The IDs of the labels to remove. Can be a system label ID (e.g., `INBOX`, `TRASH`, `STARRED`, `UNREAD`, `IMPORTANT`) or a user-defined label ID. `SPAM` cannot be removed with this tool. The tool accepts `labelIds` and not label names. Use the `list_labels` tool to get the corresponding label id to a display name for user-defined labels. */
      labelIds: string[]
      /** Required. The ID of the message to remove the labels from. */
      messageId: string
    }
    /** Removes labels from an entire thread in the authenticated user's Gmail account. This operation affects all messages currently in the thread. Use `unlabel_thread` when removing labels from an email or thread (such as marking it as read by removing `UNREAD`, archiving it by removing `INBOX`, or removing user-defined labels), even if the thread currently contains only 1 message. If unsure of a user label's ID, use the `list_labels` tool first. */
    mcp__claude_ai_Gmail__unlabel_thread: {
      /** Required. The unique identifiers of the labels to remove. Can be a system label ID (e.g., `INBOX`, `TRASH`, `STARRED`, `UNREAD`, `IMPORTANT`) or a user-defined label ID. `SPAM` cannot be removed with this tool. The tool accepts `labelIds` and not label names. Use the `list_labels` tool to get the corresponding label id to a display name for user-defined labels. */
      labelIds: string[]
      /** Required. The unique identifier of the thread to remove labels from. */
      threadId: string
    }
    /** Unmarks a specific message as Spam in the authenticated user's Gmail account. This does not return the message to the Inbox; to move it to the Inbox, add the `INBOX` label separately. To find the message ID, use the `get_thread` tool. */
    mcp__claude_ai_Gmail__unmark_message_spam: {
      /** Required. The ID of the message to unmark as Spam. */
      messageId: string
    }
    /** Unmarks an entire thread as Spam in the authenticated user's Gmail account. This does not return the thread to the Inbox; to move it to the Inbox, add the `INBOX` label separately. */
    mcp__claude_ai_Gmail__unmark_thread_spam: {
      /** Required. The ID of the thread to unmark as Spam. */
      threadId: string
    }
    /** Removes a specific message from the Trash in the authenticated user's Gmail account. This does not return the message to the Inbox; to move it to the Inbox, add the `INBOX` label separately. To find the message ID, use the `get_thread` tool. */
    mcp__claude_ai_Gmail__untrash_message: {
      /** Required. The ID of the message to remove from Trash. */
      messageId: string
    }
    /** Removes an entire thread from the Trash in the authenticated user's Gmail account. This does not return the thread to the Inbox; to move it to the Inbox, add the `INBOX` label separately. */
    mcp__claude_ai_Gmail__untrash_thread: {
      /** Required. The ID of the thread to remove from Trash. */
      threadId: string
    }
    /** Updates an existing draft email in the authenticated user's Gmail account. This operation supports merge semantics: fields provided in the request (non-empty) will overwrite the corresponding fields in the draft, while omitted (or empty) fields will preserve their existing values. Plain text body content can be provided in `body` (do NOT format `body` with Markdown), and rich-text HTML content can be provided in `htmlBody` (use valid HTML tags for formatting; if only one is provided, the other is cleared to keep content in sync). WARNING: Attachments are NOT merged. If the draft contains attachments, they will be removed unless they are explicitly re-provided in the `attachments` field of this request. Returns a Draft object with the `id`, `threadId`, and `viewUrl` fields populated. */
    mcp__claude_ai_Gmail__update_draft: {
      /** Optional. The attachments to include in the email. The combined size of attachments in the message cannot exceed 25MB. If you need to send files larger than 25MB, upload the file to Drive first and then insert the Drive link into `body` or `htmlBody`. If omitted or empty, any existing attachments on the draft will be removed. This doesn't affect Drive files attached in Gmail (see `body`). */
      attachments?: Array<unknown /* $ref #/$defs/Attachment */>
      /** Optional. The blind carbon copy recipients of the email draft. Each string MUST be a valid plain email address (e.g., "user@example.com"). If omitted or empty, the existing recipients are preserved. */
      bcc?: string[]
      /** Optional. The plain text body content of the email draft. Do NOT format this field with Markdown (such as headers `#`, bold `**`, bullet points `*`, or tables `|`). If formatted rich text is desired, use `htmlBody` instead. If `htmlBody` is also provided, this field is treated as the plain-text alternative. If both `body` and `htmlBody` are omitted or empty, the existing body is preserved. If `body` is provided but `htmlBody` is omitted, the body will be updated to plain text and the existing HTML body will be cleared. Drive files attached in Gmail appear in the existing body as their Drive links. To keep such a file attached, keep its Drive link in the new `body` or `htmlBody`; to remove it, remove the link (links within quoted history are ignored for chip preservation). */
      body?: string
      /** Optional. The carbon copy recipients of the email draft. Each string MUST be a valid plain email address (e.g., "user@example.com"). If omitted or empty, the existing recipients are preserved. */
      cc?: string[]
      /** Required. The unique identifier of the draft to update. */
      draftId: string
      /** Optional. The HTML content of the email draft. If provided, this will be used as the rich-text version of the email. Use this field (with valid HTML tags such as `p`, `b`, `ul`, `li`, `h1`) whenever rich text formatting is needed. If both `body` and `htmlBody` are omitted or empty, the existing body is preserved. If `htmlBody` is provided but `body` is omitted, the body will be updated to HTML and the existing plain text body will be cleared. Drive files attached in Gmail are kept only if their Drive links are kept (see `body`). */
      htmlBody?: string
      /** Optional. The subject line of the email. If omitted or empty, the existing subject is preserved. */
      subject?: string
      /** Optional. The primary recipients of the email draft. Each string MUST be a valid plain email address (e.g., "user@example.com"). If omitted or empty, the existing recipients are preserved. */
      to?: string[]
    }
    /** Modifies an existing label's name, color, and visibility settings in the user's Gmail account. */
    mcp__claude_ai_Gmail__update_label: {
      /** Deprecated: Do not use. Use `colorPreset` instead. Legacy field for raw text and background color hex strings. */
      color?: unknown /* $ref #/$defs/LabelColor */
      /** Optional. The new color preset tile to assign to the label. Select from predefined contrast-safe color options (e.g., LABEL_COLOR_PRESET_RED, LABEL_COLOR_PRESET_BLUE, LABEL_COLOR_PRESET_BLACK, LABEL_COLOR_PRESET_GREEN). If omitted, existing label color is preserved. */
      colorPreset?: "LABEL_COLOR_PRESET_UNSPECIFIED" | "LABEL_COLOR_PRESET_BLACK" | "LABEL_COLOR_PRESET_DARK_GRAY" | "LABEL_COLOR_PRESET_GRAY" | "LABEL_COLOR_PRESET_LIGHT_GRAY" | "LABEL_COLOR_PRESET_WHITE" | "LABEL_COLOR_PRESET_RED" | "LABEL_COLOR_PRESET_ORANGE" | "LABEL_COLOR_PRESET_YELLOW" | "LABEL_COLOR_PRESET_GREEN" | "LABEL_COLOR_PRESET_MINT" | "LABEL_COLOR_PRESET_TEAL" | "LABEL_COLOR_PRESET_BLUE" | "LABEL_COLOR_PRESET_PURPLE" | "LABEL_COLOR_PRESET_PINK" | "LABEL_COLOR_PRESET_DARK_RED" | "LABEL_COLOR_PRESET_DARK_ORANGE" | "LABEL_COLOR_PRESET_DARK_GREEN" | "LABEL_COLOR_PRESET_DARK_BLUE" | "LABEL_COLOR_PRESET_DARK_PURPLE" | "LABEL_COLOR_PRESET_DARK_PINK" | "LABEL_COLOR_PRESET_BROWN"
      /** Optional. The human-readable display name of the label. */
      displayName?: string
      /** Required. The unique identifier of the label to modify. Use the `list_labels` tool to get the corresponding label id to a display name for user-defined labels. */
      labelId: string
      /** Optional. The new visibility of the label in the label list in the Gmail web interface. */
      labelListVisibility?: "LABEL_LIST_VISIBILITY_UNSPECIFIED" | "LABEL_SHOW" | "LABEL_SHOW_IF_UNREAD" | "LABEL_HIDE"
      /** Optional. The new visibility of messages with this label in the message list in the Gmail web interface. */
      messageListVisibility?: "MESSAGE_LIST_VISIBILITY_UNSPECIFIED" | "SHOW" | "HIDE"
    }
    /** Atomically adds and/or removes labels from a specific message in the authenticated user's Gmail account. Requires at least one of `addLabelIds` or `removeLabelIds` to be provided. Moving an email between labels can be accomplished in a single call by specifying the target label in `addLabelIds` and the current label in `removeLabelIds`. For inbox category tabs, adding the target `CATEGORY_*` label (e.g. `CATEGORY_PERSONAL` for Primary) is sufficient; Gmail automatically removes the previous category. */
    mcp__claude_ai_Gmail__update_message_labels: {
      /** Optional. The IDs of the labels to add. Can be a system label ID (e.g., `INBOX`, `STARRED`, `UNREAD`, `IMPORTANT`) or a user-defined label ID. */
      addLabelIds?: string[]
      /** Required. The ID of the message to modify labels for. */
      messageId: string
      /** Optional. The IDs of the labels to remove. Can be a system label ID or a user-defined label ID. */
      removeLabelIds?: string[]
    }
    /** Creates an event on the given calendar. */
    mcp__claude_ai_Google_Calendar__create_event: {
      /** Optional. Create and add a Google Meet URL. Default: `false`. */
      addGoogleMeetUrl?: boolean
      /** Optional. Whether the event spans the entire day. If true, start/end times are treated as midnight. */
      allDay?: boolean
      /** Optional. File attachments. */
      attachments?: Array<unknown /* $ref #/$defs/Attachment */>
      /** Optional. Deprecated: use `attendees` instead. */
      attendeeEmails?: string[]
      /** Optional. Attendees of the event. For events that are created on the user's primary calendar with at least one other attendee, the current user will automatically be added as an attendee if not already included. */
      attendees?: Array<unknown /* $ref #/$defs/Attendee */>
      /** Optional. Availability setting. */
      availability?: "AVAILABILITY_UNSPECIFIED" | "AVAILABILITY_BUSY" | "AVAILABILITY_FREE"
      /** Optional. ID of the calendar to create the event on. Email address - can be resolved using `list_calendars`. Default: primary calendar. */
      calendarId?: string
      /** Optional. The color of the event. For a list of color IDs, refer to the documentation of the Event resource. */
      colorId?: string
      /** Optional. Description. Can contain HTML. */
      description?: string
      /** Required. End time (ISO 8601, for example `2026-04-30T11:00:00`). Follows the same rules as `startTime`. */
      endTime: string
      /** Optional. Type of the event. */
      eventType?: "EVENT_TYPE_UNSPECIFIED" | "DEFAULT" | "OUT_OF_OFFICE" | "FOCUS_TIME" | "WORKING_LOCATION" | "BIRTHDAY" | "FROM_GMAIL"
      /** Optional. Specific Google Meet URL or meeting ID. Overrides `addGoogleMeetUrl`. */
      googleMeetUrl?: string
      /** Optional. Guest permissions. */
      guestPermissions?: unknown /* $ref #/$defs/GuestPermissions */
      /** Optional. Location. */
      location?: string
      /** Optional. Which email notification should be sent for this event update. Default: `ALL`. */
      notificationLevel?: "NOTIFICATION_LEVEL_UNSPECIFIED" | "NONE" | "EXTERNAL_ONLY" | "ALL"
      /** Optional. Reminders override calendar defaults. */
      overrideReminders?: Array<unknown /* $ref #/$defs/Reminder */>
      /** Optional. Recurrence rules as `RRULE`, `RDATE`, or `EXDATE` strings (per RFC 5545). */
      recurrenceData?: string[]
      /** Required. Start time (ISO 8601, for example `2026-04-30T10:00:00`). Pass the local time with no UTC offset and no trailing `Z`; only include an offset if the user themselves stated one. If the user named a time zone, leave this without offset and put its IANA name in this request's top-level `timeZone` field. */
      startTime: string
      /** Required. Title. */
      summary: string
      /** Optional. The time zone the event should be created in, as an IANA Time Zone Database name (for example, `America/Los_Angeles`). Only use this parameter if the user explicitly states a time zone, but always set it when they do, even if that time zone looks like the user's own. Otherwise leave it unset: the server resolves the user's time zone automatically. */
      timeZone?: string
      /** Optional. Whether to use the default reminders for the event. If true, the event will use default reminders. Cannot be set to true if `overrideReminders` are specified. If set to false and `overrideReminders` is empty or unset, the event will have no reminders. Defaults to `false` if `overrideReminders` is set, otherwise defaults to `true`. */
      useDefaultReminders?: boolean
      /** Optional. Visibility of the event. Possible values are: - `default` - Uses the default visibility for events on the calendar. Default value. - `public` - The event is public and event details are visible to all readers of the calendar. - `private` - Only event attendees may view event details. */
      visibility?: string
      /** Optional. Working location properties (if `eventType` is `WORKING_LOCATION`). */
      workingLocationProperties?: unknown /* $ref #/$defs/WorkingLocationProperties */
    }
    /** Deletes an event on the given calendar. */
    mcp__claude_ai_Google_Calendar__delete_event: {
      /** Optional. ID of the calendar containing the event. Email address - can be resolved using `list_calendars`. Default: primary calendar. */
      calendarId?: string
      /** Required. The ID of the event to delete. */
      eventId: string
      /** Optional. Which email notification should be sent for this event update. Default: `ALL`. */
      notificationLevel?: "NOTIFICATION_LEVEL_UNSPECIFIED" | "NONE" | "EXTERNAL_ONLY" | "ALL"
    }
    /** Returns a single event on the given calendar. */
    mcp__claude_ai_Google_Calendar__get_event: {
      /** Optional. ID of the calendar containing the event. Email address - can be resolved using `list_calendars`. Default: primary calendar. */
      calendarId?: string
      /** Required. Event ID. Can be resolved using `list_events` or `search_events`. */
      eventId: string
    }
    /** Returns the calendars this user owns or has subscribed to. These are the calendars that show up in the calendar list if the user opens Google Calendar. This tool returns a subset of all accessible calendars; other calendars shared with the user can be accessed directly by their `calendarId` (email identifier) without subscribing to them first. Use this tool to resolve calendar identifying data (for example, 'my family calendar') into its corresponding `calendarId` (email identifier). */
    mcp__claude_ai_Google_Calendar__list_calendars: {
      /** Optional. Max results per page. Default `100`, max `250`. */
      pageSize?: number
      /** Optional. Token specifying which result page to return. */
      pageToken?: string
    }
    /** Returns events on the given calendar matching all specified constraints. Time constraints should not be specified unless requested by the user. For open-ended keyword or topic-based searches on the primary calendar, the search_events tool must be used instead. */
    mcp__claude_ai_Google_Calendar__list_events: {
      /** Optional. ID of the calendar containing the events. Email address - can be resolved using `list_calendars`. Default: primary calendar. */
      calendarId?: string
      /** Optional. The upper bound of a time range. Must only be set when a specific timeframe or a time in the past is requested by the user. Must be an ISO 8601 timestamp greater than `startTime`. Default: `startTime` + 7 days. Follows the same rules as `startTime`, including when passing `startTime` + 7 days: no UTC offset and no trailing `Z`. */
      endTime?: string
      /** Optional. The event types to return. If empty, only the following event types are returned: `DEFAULT`, `OUT_OF_OFFICE`, `FOCUS_TIME`, `FROM_GMAIL` */
      eventType?: Array<"EVENT_TYPE_UNSPECIFIED" | "DEFAULT" | "OUT_OF_OFFICE" | "FOCUS_TIME" | "WORKING_LOCATION" | "BIRTHDAY" | "FROM_GMAIL">
      /** Optional. Deprecated: use `eventType` instead. */
      eventTypeFilter?: string[]
      /** Optional. Free-form case-insensitive search matching title, description, location, or attendees. Matches events containing all query terms verbatim (AND search). */
      fullText?: string
      /** Optional. The order in which events should be returned. Possible values are: - `default` - Unspecified, but deterministic ordering (default). - `startTime` - Order by start time ascending. - `startTimeDesc` - Order by start time descending. - `lastModified` - Order by last modification time ascending. */
      orderBy?: string
      /** Optional. Max events per page (default `100`, max `250`). Recommended: `10`. */
      pageSize?: number
      /** Optional. Next page token. Use the value from the previous page's `nextPageToken`. */
      pageToken?: string
      /** Optional. The lower bound of a time range. Must only be set when a specific timeframe is requested by the user. Must be an ISO 8601 timestamp less than `endTime`. Default: now. Pass the local time with no UTC offset and no trailing `Z` (for example `2026-04-30T10:00:00`), including when passing now; only include an offset if the user themselves stated one. If the user named a time zone, leave this without offset and put its IANA name in this request's top-level `timeZone` field. */
      startTime?: string
      /** Optional. The time zone (IANA ID, for example `Europe/Zurich`) used to resolve timezone-less dates. Only use this parameter if the user explicitly states a time zone, but always set it when they do, even if that time zone looks like the user's own. Otherwise leave it unset: the server resolves the user's time zone automatically. */
      timeZone?: string
    }
    /** Responds to an event on a calendar. */
    mcp__claude_ai_Google_Calendar__respond_to_event: {
      /** Optional. ID of the calendar containing the event. Email address - can be resolved using `list_calendars`. Default: primary calendar. */
      calendarId?: string
      /** Required. The ID of the event to respond to. */
      eventId: string
      /** Optional. Which email notification should be sent for this event update. Default: `EXTERNAL_ONLY`. */
      notificationLevel?: "NOTIFICATION_LEVEL_UNSPECIFIED" | "NONE" | "EXTERNAL_ONLY" | "ALL"
      /** Optional. The user's comment attached to the response. */
      responseComment?: string
      /** Required. The new user's response status of the event. Possible values are: - `declined` - The attendee has declined the invitation. - `tentative` - The attendee has tentatively accepted the invitation. - `accepted` - The attendee has accepted the invitation. */
      responseStatus: string
    }
    /** Searches events on the user's primary calendar using semantic search. */
    mcp__claude_ai_Google_Calendar__search_events: {
      /** Optional. Maximum number of entries returned on one result page. */
      pageSize?: number
      /** Optional. Token specifying which result page to return. */
      pageToken?: string
      /** Required. Query string to search for events (case-insensitive). */
      query: string
    }
    /** Suggests time periods across one or more calendars. */
    mcp__claude_ai_Google_Calendar__suggest_time: {
      /** Required. Attendee emails to find free time for. */
      attendeeEmails: string[]
      /** Optional. Min duration of free slot in minutes. Default: `30`. */
      durationMinutes?: number
      /** Required. Query interval end (ISO 8601). Follows the same rules as `startTime`. */
      endTime: string
      /** Preferences to find suggested time. */
      preferences?: unknown /* $ref #/$defs/Preferences */
      /** Required. Query interval start (ISO 8601). Pass the local time with no UTC offset and no trailing `Z` (for example `2026-04-30T10:00:00`); only include an offset if the user themselves stated one. If the user named a time zone, leave this without offset and put its IANA name in this request's top-level `timeZone` field. */
      startTime: string
      /** Optional. The time zone the search times should be interpreted in (IANA ID, for example `Europe/Zurich`). Only use this parameter if the user explicitly states a time zone, but always set it when they do, even if that time zone looks like the user's own. Otherwise leave it unset: the server resolves the user's time zone automatically. */
      timeZone?: string
    }
    /** Updates an event on the given calendar. */
    mcp__claude_ai_Google_Calendar__update_event: {
      /** Optional. If true, creates or updates a Google Meet URL for the event. Ignored if Meet is disabled. */
      addGoogleMeetUrl?: boolean
      /** Optional. File attachments to add to the event. */
      addedAttachments?: Array<unknown /* $ref #/$defs/Attachment */>
      /** Optional. Deprecated: use `addedAttendees` instead. */
      addedAttendeeEmails?: string[]
      /** Optional. Attendees to add to the event. */
      addedAttendees?: Array<unknown /* $ref #/$defs/Attendee */>
      /** Optional. Changes the event to all-day. If set, `startTime`/`endTime` must also be provided. */
      allDay?: boolean
      /** Optional. Whether the event blocks time on the calendar. */
      availability?: "AVAILABILITY_UNSPECIFIED" | "AVAILABILITY_BUSY" | "AVAILABILITY_FREE"
      /** Optional. ID of the calendar containing the event. Email address - can be resolved using `list_calendars`. Default: primary calendar. */
      calendarId?: string
      /** Optional. New color of the event. For a list of color IDs, refer to the documentation of the Event resource. */
      colorId?: string
      /** Optional. New description. Can contain HTML. */
      description?: string
      /** Optional. New end time (ISO 8601). Follows the same rules as `startTime`. */
      endTime?: string
      /** Required. Event ID. Can be resolved using `list_events` or `search_events`. */
      eventId: string
      /** Optional. Allows attaching an existing Google Meet URL or meeting ID to the event. Overrides the value of `addGoogleMeetUrl`. */
      googleMeetUrl?: string
      /** Optional. Guest permission settings for this event. */
      guestPermissions?: unknown /* $ref #/$defs/GuestPermissions */
      /** Optional. New location. */
      location?: string
      /** Optional. Email notification to send for this event update. Default: `ALL`. */
      notificationLevel?: "NOTIFICATION_LEVEL_UNSPECIFIED" | "NONE" | "EXTERNAL_ONLY" | "ALL"
      /** Optional. If set, replaces all existing reminders for the event. */
      overrideReminders?: Array<unknown /* $ref #/$defs/Reminder */>
      /** Optional. File attachments to remove from the event. */
      removedAttachmentFileUrls?: string[]
      /** Optional. The attendees of the event to remove, as email addresses. */
      removedAttendeeEmails?: string[]
      /** Optional. New start time (ISO 8601). Preserves duration if updating only start. Pass the local time with no UTC offset and no trailing `Z` (for example `2026-04-30T10:00:00`); only include an offset if the user themselves stated one. If the user named a time zone, leave this without offset and put its IANA name in this request's top-level `timeZone` field. */
      startTime?: string
      /** Optional. New title. */
      summary?: string
      /** Optional. The time zone the event should be updated to, as an IANA Time Zone Database name (for example, `America/Los_Angeles`). Only use this parameter if the user explicitly states a time zone, but always set it when they do, even if that time zone looks like the user's own. Otherwise leave it unset: the server resolves the user's time zone automatically. */
      timeZone?: string
      /** Optional. Whether to use the default reminders for the event. If true, the event will use default reminders (and clear override reminders). Cannot be set to true if `overrideReminders` are specified. If set to false and `overrideReminders` is empty or unset, all reminders are removed. */
      useDefaultReminders?: boolean
      /** Optional. New visibility of the event. Possible values are: - `default` - Uses the default visibility for events on the calendar. Default value. - `public` - Event details are visible to all readers of the calendar. - `private` - The event is private and only event attendees may view event details. */
      visibility?: string
    }
    /** Call this tool to copy an existing File in Google Drive. The tool allows specifying a new title and a parent folder for the copy. If the title is not specified, the copy title will be 'Copy of {original title}'. If the parent folder is not specified, the copy will be created in the same folder as the original file, unless the requesting user does not have write access to that folder, in which case the copy will be created in the user's root folder. Pregenerated file IDs (`pregeneratedId`, obtained from `generate_ids`) are supported when copying non-Google Workspace files. Returns the newly created File object upon successful copying. */
    mcp__claude_ai_Google_Drive__copy_file: {
      /** Required. The ID of the file to copy. */
      fileId: string
      /** The parent id of the newly created file. If empty, the file will be created with the same parent as the original file. */
      parentId?: string
      /** Optional. The pregenerated id of the newly created file, obtained from the `generate_ids` tool. Supported for binary/blob files; not supported for native Google Workspace document types. */
      pregeneratedId?: string
      /** The title of the newly created file. If empty, the title will be 'Copy of {original file title}'. */
      title?: string
    }
    /** Call this tool to create or upload a File to Google Drive. If uploading content, prefer `textContent` for text content. For non-UTF8 contents, use the `base64Content` field and base64 encode the data to set on that field. Returns a single File object upon successful creation. The following Google first-party mime types can be created without providing content: - `application/vnd.google-apps.document` - `application/vnd.google-apps.spreadsheet` - `application/vnd.google-apps.presentation` Folders can be created by setting the mime type to `application/vnd.google-apps.folder`. When uploading content, the `contentMimeType` field is required and should match the type of the content being uploaded. By default, supported content will be converted to Google first-party mime types. To disable conversions for first-party mime types, set `disableConversionToGoogleType` to true. Pregenerated file IDs (`pregeneratedId`, obtained from `generate_ids`) are supported for non-Google Workspace files and folders (`application/vnd.google-apps.folder`). When uploading content with `pregeneratedId`, `disableConversionToGoogleType` must be set to true. */
    mcp__claude_ai_Google_Drive__create_file: {
      /** Optional. The base64 encoded content to upload. It's an error to set this and `textContent`. */
      base64Content?: string
      /** Deprecated: Use `base64Content` or `textContent` instead. The content of the file encoded as base64. The content field should always be base64 encoded regardless of the mime type of the file. */
      content?: string
      /** The mime type of the content being uploaded. Required when any type of content is provided. */
      contentMimeType?: string
      /** Set to true to retain the passed in content mime type and not convert to a Google type. For example, without this a `text/plain` content mime type will be converted to to `application/vnd.google-apps.document`. Has no effect for types that do not have a Google equivalent. */
      disableConversionToGoogleType?: boolean
      /** Set to true to disable inherited permissions on the created folder, restricting access to only users with direct permissions on the folder. */
      inheritedPermissionsDisabled?: boolean
      /** Deprecated: DO NOT USE!! Set `contentMimeType` instead. */
      mimeType?: string
      /** The parent id of the file. */
      parentId?: string
      /** Optional. The pregenerated id of the file to create, obtained from the `generate_ids` tool. Supported for binary/blob files and folders (`application/vnd.google-apps.folder`); not supported for native Google Workspace document types. When uploading content with a pregenerated id, `disableConversionToGoogleType` must be set to true. */
      pregeneratedId?: string
      /** Optional. The (UTF-8) text content to upload. It's an error to set this and `base64Content`. */
      textContent?: string
      /** Required. The title of the file. */
      title: string
    }
    /** Call this tool to download the content of a Drive file as a base64 encoded string. If the file is a Google Drive first-party mime type, the `exportMimeType` field specifies the desired export mime type. When the field is unset, defaults to plain text types (e.g. `text/plain`, `text/csv`). If the file is not found, try using other tools like `search_files` to find the file the user is requesting. If the user wants a natural language representation of their Drive content, use the `read_file_content` tool (`read_file_content` should be smaller and easier to parse). */
    mcp__claude_ai_Google_Drive__download_file_content: {
      /** Optional. For Google native files, the MIME type to export the file to, ignored otherwise. Defaults to text if not specified. */
      exportMimeType?: string
      /** Required. The ID of the file to retrieve. */
      fileId: string
      /** Optional. The revision id for the version of the file to download. If not specified, the latest revision will be downloaded. */
      revisionId?: string
    }
    /** Call this tool to find general metadata about a user's Drive file. Context window token management can be tuned via `snippetVerbosity` (default is `SnippetVerbosity.DETAILED`) or if only metadata is needed, use `excludeContentSnippets`. If the file is not found, try using other tools like `search_files` to find the file the user is requesting. */
    mcp__claude_ai_Google_Drive__get_file_metadata: {
      /** If `true`, the content snippet will be excluded from the response. Must not be set to `true` if `snippetVerbosity` is specified. */
      excludeContentSnippets?: boolean
      /** Required. The ID of the file to retrieve. */
      fileId: string
      /** Optional. When true, also returns `externality_state`. Defaults to `false`. */
      includeExternalityState?: boolean
      /** Optional. When true, also returns `owner_name`, `last_modifying_user_name`, `last_modifying_user_email`, `visibility`, and `last_commented_time`. Defaults to `false`. */
      includeRichMetadata?: boolean
      /** Optional. Set to specify how verbose the snippets should be. Defaults to `DETAILED` if not set. Must not be set if `excludeContentSnippets` is `true`. */
      snippetVerbosity?: "UNSPECIFIED" | "BRIEF" | "MEDIUM" | "DETAILED" | "MAX_ALLOWED"
    }
    /** Call this tool to list the permissions of a Drive File. */
    mcp__claude_ai_Google_Drive__get_file_permissions: {
      /** Required. The ID of the file to get permissions for. */
      fileId: string
    }
    /** Call this tool to find general metadata about a user's shared drive. If the shared drive is not found, try using other tools like `list_shared_drives` to find the shared drive the user is requesting. */
    mcp__claude_ai_Google_Drive__get_shared_drive_metadata: {
      /** Required. The ID of the shared drive to get. */
      sharedDriveId: string
    }
    /** Call this tool to list the revisions of a Google Drive file. If the file is not found, try using other tools like `search_files` to find the file the user is requesting. */
    mcp__claude_ai_Google_Drive__list_file_revisions: {
      /** Required. The ID of the file to list revisions for. */
      fileId: string
    }
    /** Call this tool to find recent files for a user specified a sort order. Default sort order is `recency` if orderBy is not set or set to an unsupported value. Context window token management can be tuned via `snippetVerbosity` (default is `SnippetVerbosity.DETAILED`) or if only metadata is needed, use `excludeContentSnippets`. Supported sort orders are: - `recency`: The most recent timestamp from the file's date-time fields. - `lastModified`: The last time the file was modified by anyone. - `lastModifiedByMe`: The last time the file was modified by the user. The default page size is 10. Utilize `nextPageToken` to paginate through the results. */
    mcp__claude_ai_Google_Drive__list_recent_files: {
      /** If `true`, the content snippet will be excluded from the response. Must not be set to `true` if `snippetVerbosity` is specified. */
      excludeContentSnippets?: boolean
      /** Optional. When true, also returns `externality_state` for each file. Defaults to `false`. */
      includeExternalityState?: boolean
      /** The sort order for the files. */
      orderBy?: string
      /** The maximum number of files to return. */
      pageSize?: number
      /** The page token to use for pagination. */
      pageToken?: string
      /** Optional. Set to specify how verbose the snippets should be. Defaults to `DETAILED` if not set. Must not be set if `excludeContentSnippets` is `true`. */
      snippetVerbosity?: "UNSPECIFIED" | "BRIEF" | "MEDIUM" | "DETAILED" | "MAX_ALLOWED"
    }
    /** Search for shared drives using a structured query (syntax: `query_term operator values`). Query terms & operators: - `name` (ops: contains, =, !=) — shared drive name Other operators: `and`, `or`, `not`. Combine clauses with `and`, `or`, `not`, and parentheses. String values must be single-quoted; escape embedded quotes as `\'`. Examples: - `name contains 'hello' and name contains 'goodbye'` Use `nextPageToken` to paginate. An empty response means no more results. */
    mcp__claude_ai_Google_Drive__list_shared_drives: {
      /** The maximum number of shared drives to return in each page. */
      pageSize?: number
      /** The page token to use for pagination. */
      pageToken?: string
      /** The query to search for shared drives. */
      query?: string
    }
    /** Call this tool to fetch a natural language representation of a known Drive file, and if specified, its comments. REQUIREMENTS & WORKFLOW: - `fileId` is required. You MUST pass an exact Drive file ID returned by a previous discovery tool (`search_files` or `list_recent_files`) or provided explicitly in the user prompt. - If given a file title, name, or topic without an explicit `fileId`, you MUST FIRST call `search_files` to find the file and retrieve its `fileId` before invoking this tool. - Set `includeComments` to `true` when the user asks about comments, feedback, action items, open questions, or discussion threads on the file, or before replying to or resolving a comment. The file content may be incomplete for very large files. The text representation will change over time, so don't make assumptions about the particular format of the text returned by this tool. If supported and specified, comment tags will be included in the content. Supported Mime Types: - `application/vnd.google-apps.document` (supports comments) - `application/vnd.google-apps.presentation` (supports comments) - `application/vnd.google-apps.spreadsheet` (supports comments) - `application/pdf` - `application/msword` - `application/vnd.openxmlformats-officedocument.wordprocessingml.document` - `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` - `application/vnd.openxmlformats-officedocument.presentationml.presentation` - `application/vnd.oasis.opendocument.spreadsheet` - `application/vnd.oasis.opendocument.presentation` - `application/x-vnd.oasis.opendocument.text` - `image/png` - `image/jpeg` - `image/jpg` - `text/*` - `video/*` (when a transcript is available) If the file is not found, try using other tools like `search_files` to find the file the user is requesting using keywords. */
    mcp__claude_ai_Google_Drive__read_file_content: {
      /** Required. The ID of the file to retrieve. */
      fileId: string
      /** Whether to include comments in the response. Set to true when the user asks about comments, feedback, action items, open questions, or discussion threads on the file, or before replying to or resolving a comment. Comments will be inlined in the text content of the file with a mapping to the comment threads. Note: Comments are only supported for Google Docs, Slides, and Sheets. */
      includeComments?: boolean
    }
    /** Call this tool to request access to a Google Drive file. */
    mcp__claude_ai_Google_Drive__request_access: {
      /** Optional. Optional message embedded in the request. This will appear in the email sent to the owner of the file. */
      emailMessage?: string
      /** Required. The ID of the file to request access to. */
      fileId: string
      /** Required. The role to request. Supported roles (in descending order of access level): * `writer` * `commenter` * `reader` */
      role: string
    }
    /** Search for Drive files using a structured query (syntax: `query_term operator values`). Only terms in this list are supported. Combine clauses with `and`, `or`, `not`, and parentheses. String values must be single-quoted; escape embedded quotes as `\'`. Context window token management can be tuned via `snippetVerbosity` (default is `SnippetVerbosity.DETAILED`) or if only metadata is needed, use `excludeContentSnippets`. To display a folder hierarchy, directory tree structure, or recursive directory and file counts, prefer `get_folder_tree` (when available) over emulating tree traversal with `search_files`; use `search_files` first only if you need to look up a named folder's ID. Use `title contains` instead of `title =` when searching by file or folder name, unless the user explicitly asks for an exact full-title match. Do NOT include document type terms (e.g., 'presentation', 'slides', 'deck', 'document', 'doc', 'spreadsheet', 'sheet', 'pdf', 'folder', 'project') inside `title` or `fullText` clauses. Separate title keywords from file type terms and map them to `mimeType` clauses in the query. Where a folder ID is expected (`parentId`, `ancestors`), `'root'` means the user's "My Drive". Query terms & operators: - `title` (ops: contains, =, !=) — file title - `fullText` (ops: contains) — title or body text - `mimeType` (ops: contains, =, !=) — MIME type - `modifiedTime`, `viewedByMeTime`, `createdTime` (ops: `<=`, `<`, `=`, `!=`, `>`, `>=`). Use RFC 3339 UTC, e.g., `2012-06-04T12:00:00-08:00`. Date types not comparable. - `parentId` (ops: `=`, `!=`). Direct children only. - `ancestors` (use `'<folderId>' in ancestors`). Files anywhere under the folder, including nested subfolders. Recently moved files may take a short time to appear. - `owner` (ops: `=`, `!=`). Use `'me'` for the requesting user. - `readers`, `writers` (use `'me' in readers` or `'user@example.com' in writers`). - `creator` (ops: `=`, `!=`). `'me'` or an email — who created the file. - `sharedFrom` (ops: `=`, `!=`). An email — who shared the file with the user. - `sharedTo` (ops: `=`, `!=`). An email — who the user shared the file with. - `visibility` (ops: `=`, `!=`): `'anyoneWithLink'`, `'anyoneCanFind'`, `'anyone'`, `'domainWithLink'`, `'domainCanFind'`, `'domain'`, `'limited'` (not shared via link, domain or publicly), `'external'` (shared with people outside the user's organization). - `sharedWithMe`, `starred` (ops: `=`, `!=`). `true` or `false`. - `folderProperties` (use `'value' in folderProperties`): `'syncedComputer'` (synced computer), `'syncFolder'` (synced folder). - `followUp` (ops: `=`, `!=`): `'assignedcomments'` (aliases `'todos'`, `'actionitems'`), `'suggestions'`, `'any'` — files with open follow-ups for the user. - `trashed` (ops: `=`, `!=`). `true` or `false` (default `false`). Other operators: `and`, `or`, `not`, `in`. Examples: - `title contains 'hello' and title contains 'goodbye'` - `modifiedTime > '2024-01-01T00:00:00Z' and (mimeType contains 'image/' or mimeType contains 'video/')` - `mimeType = 'application/vnd.google-apps.project'` (for Drive projects) - `parentId = '1234567'` (direct children of a folder) - `'1234567' in ancestors and mimeType = 'application/pdf'` (PDFs anywhere under a folder) - `fullText contains 'hello'` - `owner = 'test@example.org'` - `sharedWithMe = true` - `starred = true` - `owner = 'me'` (for files owned by the user) - `'colleague@example.org' in writers and sharedFrom = 'colleague@example.org'` - `owner = 'me' and visibility = 'anyone'` (user's files shared publicly or by link) - `'syncedComputer' in folderProperties` Use `nextPageToken` to paginate. Duplicate results can occur across page boundaries. An empty response means no more results. */
    mcp__claude_ai_Google_Drive__search_files: {
      /** If `true`, the content snippet will be excluded from the response. Must not be set to `true` if `snippetVerbosity` is specified. */
      excludeContentSnippets?: boolean
      /** Optional. When true, also returns `externality_state` for each file. Defaults to `false`. */
      includeExternalityState?: boolean
      /** Optional. When true, also returns `owner_name`, `last_modifying_user_name`, `last_modifying_user_email`, `visibility`, and `last_commented_time`. Defaults to `false`. */
      includeRichMetadata?: boolean
      /** Optional. The sort order for the search results. Specifies a single sort clause with syntax `<field> [asc|desc]`. Supported fields: - `modifiedTime` (defaults to `desc`) - `viewedByMeTime` (defaults to `desc`) Examples: `modifiedTime desc`, `viewedByMeTime`. If omitted or empty, results are ordered by relevance descending. Unsupported fields or invalid directions return an error. */
      orderBy?: string
      /** The maximum number of files to return in each page. */
      pageSize?: number
      /** The page token to use for pagination. */
      pageToken?: string
      /** The search query. */
      query?: string
      /** Optional. Set to specify how verbose the snippets should be. Defaults to `DETAILED` if not set. Must not be set if `excludeContentSnippets` is `true`. */
      snippetVerbosity?: "UNSPECIFIED" | "BRIEF" | "MEDIUM" | "DETAILED" | "MAX_ALLOWED"
    }
    /** Moves a Google Drive file to the user's trash. It does not permanently delete the file.Returns an empty response upon successful completion. */
    mcp__claude_ai_Google_Drive__trash_file: {
      /** Required. The ID of the file to trash. */
      fileId: string
    }
    /** Call this tool to update the metadata of, or lock/unlock, a Google Drive file. If the file is not found, try using other tools like `search_files` to find the file the user is attempting to update. For moving files, use `search_files` to identify the destination parent id. For folders, `folderColorRgb` changes the folder color. It must be an RGB hex string in the format `#RRGGBB` and is snapped to the nearest color in Drive's folder color palette. */
    mcp__claude_ai_Google_Drive__update_file: {
      /** Optional. The updated description of the file. If provided as an empty string, clears the existing description. */
      description?: string
      /** Optional. Restrictions applied to downloading, printing, and copying the file. Only the file's owner (or an organizer in a shared drive) can modify download restrictions. Cannot be set on folders, Google Sites, or Google Forms. */
      downloadRestriction?: unknown /* $ref #/$defs/DownloadRestriction */
      /** Optional. Opaque version token used for optimistic concurrency control (preventing concurrent edit conflicts). If set, the update fails with FAILED_PRECONDITION if the file has been modified since the etag was returned. OMIT this field if you have not previously retrieved the file. Never fabricate or manually format an etag value. ONLY pass the exact, unaltered string previously received in `File.etag` or `Revision.file_etag` from a prior read or write operation. */
      etag?: string
      /** Required. The ID of the file to update. */
      fileId: string
      /** The updated color of the folder, as an RGB hex string in the format `#RRGGBB` (e.g. `#4986e7`). Only applies to folders. The color is snapped to the nearest color in Drive's folder color palette. */
      folderColorRgb?: string
      /** Optional. Whether inherited permissions are disabled on the folder. Set to true to disable inherited permissions (restricting access to only users with direct permissions on the folder), or false to re-enable inherited permissions. Only supported for folders. */
      inheritedPermissionsDisabled?: boolean
      /** The updated parent id of the file. If the file has an existing parent, it will be replaced, resulting in a folder move. If provided, must not be empty. */
      parentId?: string
      /** Optional. Whether the content of the file is read-only. Setting this to true locks the file to prevent edits, comments, suggestions, and title changes. Setting this to false unlocks a previously locked file. */
      readOnly?: boolean
      /** Optional. Optional reason for why the file was put into a read-only (locked) state. Can only be set when `readOnly` is set to true. */
      readOnlyReason?: string
      /** Updates the starred state of the file. */
      starred?: boolean
      /** The updated title of the file. If provided, must not be empty. */
      title?: string
      /** Optional. Whether users with only writer permission can modify the file's permissions and share the file. */
      writersCanShare?: boolean
    }
    /** List what still blocks closing a ticket; changes nothing. Use before close_ticket to see what live work remains. */
    "mcp__plugin_mightymodels_mighty-mcp__close_check": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
    }
    /** Close a ticket with no live work left and write its archive. Use once close_check reports nothing blocking. Final: refused on a closed ticket, and a closed ticket cannot be reopened. */
    "mcp__plugin_mightymodels_mighty-mcp__close_ticket": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** One line on what the ticket delivered; closing needs it. */
      shipped?: string
      /** The pull request URL or number, if the work has one. */
      pr?: string | null
      /** Surprises a later reader of the archive should know, one per entry. */
      gotchas?: string[]
    }
    /** Journal one crashout. Use after a session goes wrong, to record the rant, failures, root cause and corrective action. A blank field or an empty list of failures is refused. */
    "mcp__plugin_mightymodels_mighty-mcp__crashout_add": {
      /** The ticket the crashout happened on, if any. */
      ticket?: string | null
      /** The branch the crashout happened on, if any. */
      branch?: string | null
      /** How severe the crashout was. */
      severity: "mild-tilt" | "heated" | "crashout" | "full-meltdown"
      /** Whether the crashout was deserved, split or unreasonable. */
      verdict: "deserved" | "split" | "unreasonable"
      /** The crashout, told in your own words. */
      rant: string
      /** What went wrong, one failure per entry. */
      failures: string[]
      /** Why the failures happened. */
      root_cause: string
      /** What was or will be done to prevent a repeat. */
      corrective_action: string
      /** Whether the reporter barked back at the one who caused it. */
      barked_back: boolean
    }
    /** Show the newest crashout; changes nothing. Use to recall the last recorded failure. For patterns across many, use crashout_stats. */
    "mcp__plugin_mightymodels_mighty-mcp__crashout_last": {}
    /** Show the patterns across the latest crashouts; changes nothing. Use to spot a recurring failure. For one entry, use crashout_last. */
    "mcp__plugin_mightymodels_mighty-mcp__crashout_stats": {}
    /** List the recorded decisions of a ticket or an investigation, newest first, each with its question and answer; changes nothing. Use to recall what the user decided. Pass slug for a ticket or investigation_id for an investigation, exactly one of the two. */
    "mcp__plugin_mightymodels_mighty-mcp__decisions_list": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug?: string | null
      /** The investigation id, such as 20260801-queue-drains-slowly. */
      investigation_id?: string | null
    }
    /** Record a fix that failed, with the hypothesis it tested. Use when a verification still fails after an attempted fix, before trying the next one. Refused once the task's three attempts are spent. */
    "mcp__plugin_mightymodels_mighty-mcp__failed_fix_record": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** The task id: T, C or R and a number, such as T3 or R1. */
      task_id: string
      /** The cause the failed fix assumed, in one sentence. */
      hypothesis: string
    }
    /** Add one round of entries to an investigation's ledger. Use after each round of reading or testing to record what was learned. */
    "mcp__plugin_mightymodels_mighty-mcp__investigation_add": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      investigation_id: string
      /** The investigation round these entries belong to. */
      round: number
      /** The entries to append to the ledger. */
      entries: Array<{
        /** known (needs a cite), open, decision (from the user only), resource (needs a cite) or next (never from the primary). */
        kind: "known" | "open" | "decision" | "resource" | "next"
        /** The entry itself, stated in one claim. */
        text: string
        /** Who supplied the entry: code-scout, web-scout, user or primary. A decision comes only from the user; a next entry never from the primary. */
        source: "code-scout" | "web-scout" | "user" | "primary"
        /** The file:line, URL#heading or path the entry rests on; a known or resource needs one. */
        cite?: string | null
        /** The sequence numbers of earlier entries this one retires. */
        supersedes?: number[]
      }>
    }
    /** Show the knowns table with each row current or a lead at HEAD; changes nothing. Use before relying on an earlier finding. For the whole ledger, use investigation_render. */
    "mcp__plugin_mightymodels_mighty-mcp__investigation_knowns": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      investigation_id: string
      /** The entry kinds to list; omit it to list every section kind. */
      kinds?: Array<"known" | "open" | "decision" | "resource" | "next">
      /** The most live entries listed for each kind. */
      limit?: number
    }
    /** List the latest investigations with their rounds; changes nothing. Use to find an investigation id or resume earlier work. */
    "mcp__plugin_mightymodels_mighty-mcp__investigation_list": {}
    /** Render an investigation's ledger; changes nothing. Use to read the whole record. For only the established facts, use investigation_knowns. A large ledger is written to a file under .mightymodels/ and the reply names it. */
    "mcp__plugin_mightymodels_mighty-mcp__investigation_render": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      investigation_id: string
    }
    /** Start an investigation; asks the user the target's kind. Use when beginning a new question. Every call starts a new investigation under a free key. */
    "mcp__plugin_mightymodels_mighty-mcp__investigation_start": {
      /** What is being investigated, in a sentence. */
      target: string
    }
    /** Record the state of a staged ticket for the next session. Use when handing the work over or after compaction. Writes handoffs/snapshot.md and handoffs/snapshot.json and returns their paths. */
    "mcp__plugin_mightymodels_mighty-mcp__remember": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** How many entries each list in the snapshot keeps. */
      limit?: number
    }
    /** Read a reviewer's report from the run's directory and record its findings. Use after a reviewer writes its report. Findings that changed lose their decisions and outcomes, so decide them again. */
    "mcp__plugin_mightymodels_mighty-mcp__review_add": {
      /** The review run id, as review_start printed it. */
      run_id: string
      /** The reviewer whose report is read and recorded. */
      persona: "merge-vader" | "uncle-bob"
    }
    /** Decide what to do with a run's findings; asks each finding's decision and reason. Use after review_gate shows undecided findings. Overwrites a prior decision. */
    "mcp__plugin_mightymodels_mighty-mcp__review_dispose": {
      /** The review run id, as review_start printed it. */
      run_id: string
    }
    /** List a run's findings in gate order with each one's decision; changes nothing. Use to see what is still undecided. To get text for a PR comment, use review_report. */
    "mcp__plugin_mightymodels_mighty-mcp__review_gate": {
      /** The review run id, as review_start printed it. */
      run_id: string
    }
    /** List the latest review runs with their findings and verdicts; changes nothing. Use to find a run id or see which runs are open. */
    "mcp__plugin_mightymodels_mighty-mcp__review_list": {}
    /** Measure the repository and write uncle-bob-metrics.json to a review run's directory. Use before the uncle-bob review for fan-in, fan-out, cycles and sizes. For git history, use signals_*. */
    "mcp__plugin_mightymodels_mighty-mcp__review_metrics": {
      /** The review run id, as review_start printed it. */
      run_id: string
      /** How many leading path parts name a package in the summary. */
      package_depth?: number
      /** The most entries listed in each part of the summary. */
      max_listed?: number
    }
    /** Switch a run's heavier reviewer to the override model. Use when the user wants a deeper read than the default model gave. Allowed once per run. */
    "mcp__plugin_mightymodels_mighty-mcp__review_override": {
      /** The review run id, as review_start printed it. */
      run_id: string
    }
    /** Render a run's report, in full or as a review comment; changes nothing. Use when the review is decided and the text is going into a PR. To check what is undecided, use review_gate. A large report is written to a file in the run's directory and the reply names it. */
    "mcp__plugin_mightymodels_mighty-mcp__review_report": {
      /** The review run id, as review_start printed it. */
      run_id: string
      /** Full renders the whole report; comment renders a review comment. */
      shape?: "full" | "comment"
    }
    /** Record how a finding chosen for fix turned out: fixed at a commit, failed or blocked. Use after a fix is attempted. To decide a finding first, use review_dispose. */
    "mcp__plugin_mightymodels_mighty-mcp__review_resolve": {
      /** The review run id, as review_start printed it. */
      run_id: string
      /** The id of the finding being resolved. */
      finding: string
      /** How the finding was resolved. */
      result: "fixed" | "failed" | "blocked"
      /** The commit that resolved the finding, as a plain revision. */
      commit?: string | null
      /** Why the finding is resolved this way, where the result needs it. */
      reason?: string | null
    }
    /** Start a review run; asks the user the scope, depth and emphasis. Use when the user wants a branch or codebase reviewed, before dispatching any reviewer. */
    "mcp__plugin_mightymodels_mighty-mcp__review_start": {
      /** The ticket the review belongs to; the ticket scope requires it. */
      slug?: string | null
      /** The revision a branch or ticket scope is reviewed against; they require it. */
      base?: string | null
      /** The merge-vader share when emphasis is custom, 0.1 to 0.9; uncle-bob gets the rest. */
      merge_vader_share?: "0.1" | "0.2" | "0.3" | "0.4" | "0.5" | "0.6" | "0.7" | "0.8" | "0.9" | null
      /** The one reviewer to run when the depth is quick. */
      persona?: "merge-vader" | "uncle-bob" | null
    }
    /** Rank the file pairs that change together in a git history window. Use to find hidden coupling before a change that spans files. A large report is written to a file under .mightymodels/ and the reply names it. */
    "mcp__plugin_mightymodels_mighty-mcp__signals_change_coupling": {
      /** A path inside the repository to measure; omit it to measure all of it. */
      target?: string | null
      /** Only commits after this date; max_commits and baseline_ref still apply. */
      since?: string | null
      /** Only commits after this revision up to HEAD; omit it to read back from HEAD. */
      baseline_ref?: string | null
      /** The most commits read; all_history lifts this cap. */
      max_commits?: number
      /** Read every commit in the window instead of stopping at max_commits. */
      all_history?: boolean
      /** The most signals listed in the report. */
      limit?: number
      /** The fewest commits two files must share to be reported as coupled. */
      min_shared?: number
      /** Commits touching more files than this are skipped as bulk changes. */
      max_changeset?: number
    }
    /** Rank the files in a git history window by commits and lines changed. Use to see where work concentrates. A large report is written to a file under .mightymodels/ and the reply names it. */
    "mcp__plugin_mightymodels_mighty-mcp__signals_code_churn": {
      /** A path inside the repository to measure; omit it to measure all of it. */
      target?: string | null
      /** Only commits after this date; max_commits and baseline_ref still apply. */
      since?: string | null
      /** Only commits after this revision up to HEAD; omit it to read back from HEAD. */
      baseline_ref?: string | null
      /** The most commits read; all_history lifts this cap. */
      max_commits?: number
      /** Read every commit in the window instead of stopping at max_commits. */
      all_history?: boolean
      /** The most signals listed in the report. */
      limit?: number
    }
    /** Rank the files that change often and are complex now. Use to pick where a review should look first. Churn alone is signals_code_churn. A large report is written to a file under .mightymodels/ and the reply names it. */
    "mcp__plugin_mightymodels_mighty-mcp__signals_code_hotspots": {
      /** A path inside the repository to measure; omit it to measure all of it. */
      target?: string | null
      /** Only commits after this date; max_commits and baseline_ref still apply. */
      since?: string | null
      /** Only commits after this revision up to HEAD; omit it to read back from HEAD. */
      baseline_ref?: string | null
      /** The most commits read; all_history lifts this cap. */
      max_commits?: number
      /** Read every commit in the window instead of stopping at max_commits. */
      all_history?: boolean
      /** The most signals listed in the report. */
      limit?: number
    }
    /** Search the journaled rows for text like the query; changes nothing. Use before journaling or fixing, to see whether a similar failure was recorded. */
    "mcp__plugin_mightymodels_mighty-mcp__similarity_search": {
      /** The text to find similar journal entries for. */
      query: string
      /** Search only this kind of entry; omit it to search every kind. */
      kind?: "ledger-entry" | "scout-report" | "review-finding" | "crashout" | null
    }
    /** Record the plan's tasks as pending, each with its id and a title in plain words. Use once the plan is approved, before the first task_start. A task already recorded keeps its status and takes the title given. Only plan tasks, T and a number, are accepted. The next step is task_start for each task. */
    "mcp__plugin_mightymodels_mighty-mcp__task_declare": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** The plan tasks to record as pending, each with its id (such as T1) and its title. Declaring a task again replaces its title. */
      tasks: Array<{
        /** The task id: T, C or R and a number, such as T3 or R1. */
        id: string
        /** What the task does, in a few plain words a person outside the session would follow, such as "cap webhook retries at five attempts". The user is told about the task by this title, never by its id alone. */
        title: string
      }>
    }
    /** Record a stop with no commit to judge: failed or blocked from a worker's own report, superseded for a plan change. Use task_verify to record a verdict on a reported commit. */
    "mcp__plugin_mightymodels_mighty-mcp__task_mark": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** The task id: T, C or R and a number, such as T3 or R1. */
      task_id: string
      /** failed or blocked: a worker reported it cannot finish, with no commit to judge. superseded: the plan changed. For a verdict on a reported commit use task_verify. */
      to: "failed" | "blocked" | "superseded"
      /** Why the task is marked, kept in its history. */
      reason: string
    }
    /** Say whether the tasks of a ticket are ready to close. Use before close_check or when finishing. */
    "mcp__plugin_mightymodels_mighty-mcp__task_ready": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
    }
    /** Show the tasks of a ticket with their attempts. Use to see each task's status and history. To learn whether the ticket can close, use task_ready. */
    "mcp__plugin_mightymodels_mighty-mcp__task_show": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
    }
    /** Start a task for a worker on the files it owns. Use just before dispatching that worker. A large task starts with a warning to split it. Refused for a plan task never declared (use task_declare first) and for a task with no title. Name the task by its title when writing to the user. */
    "mcp__plugin_mightymodels_mighty-mcp__task_start": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** The task id: T, C or R and a number, such as T3 or R1. */
      task_id: string
      /** The title of the task. Required when the task has none on record: an R or C task on its first start, or a task declared before titles existed. A declared task keeps its title when this is left out, and takes a new one when it is given. */
      title?: string | null
      /** The worker the task is started for. */
      by: "engineer" | "architect" | "intern"
      /** The files the worker may edit, one path per entry. */
      owned: string[]
      /** The acceptance criteria the task must meet, one per entry. */
      acceptance: string[]
      /** The architect mode; pass it only when the worker is architect. */
      mode?: "recovery-implementation" | "systemic-refactor" | "diagnose-replan" | null
    }
    /** Record the primary's verdict on a reported commit: verified, failed or blocked (the last two need a reason). Use after judging that commit. Reports the base status: ancestor, not-ancestor or unresolved. For a stop with no commit, use task_mark. */
    "mcp__plugin_mightymodels_mighty-mcp__task_verify": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** The task id: T, C or R and a number, such as T3 or R1. */
      task_id: string
      /** The commit the worker reports for the task. */
      commit: string
      /** The primary verdict on the task; git facts never change it. */
      verdict: "verified" | "failed" | "blocked"
      /** Why the task failed or is blocked; required for those, refused for verified. */
      reason?: string | null
    }
    /** Show a staged ticket's record. Use when you need its scope, context or investigations again, for instance when resuming work. */
    "mcp__plugin_mightymodels_mighty-mcp__ticket_show": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
    }
    /** Replace the context lines of ticket.yml, then stage the ticket again. Use when what the ticket should carry changes mid-work. Replaces all context lines, not one. */
    "mcp__plugin_mightymodels_mighty-mcp__ticket_update_context": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** The new context entries that replace the ticket context, one per fact. */
      context: string[]
    }
    /** Validate ticket.yml and stage the ticket with the investigations it declares. Use after writing or hand-editing ticket.yml, before planning work against it. Does not create the file. */
    "mcp__plugin_mightymodels_mighty-mcp__ticket_validate": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
    }
    /** Write ticket.yml for a new ticket. Use when starting work that has no ticket yet. Asks the user the scope, compaction and branch; the call cannot pass them. Refused if the ticket exists; use ticket_update_context to change one. */
    "mcp__plugin_mightymodels_mighty-mcp__ticket_write": {
      /** The ticket slug, the name of its directory under .mightymodels. */
      slug: string
      /** What the ticket is for, in a few sentences. */
      summary: string
      /** The facts a worker needs about the ticket, one entry per fact. */
      context: string[]
      /** The GitHub issue number the ticket tracks. */
      issue?: number | null
      /** The Jira key the ticket tracks. */
      jira?: string | null
      /** URLs worth keeping with the ticket, such as docs or related work. */
      reference_urls?: string[]
      /** Slugs of the investigations this ticket draws on. */
      investigations?: string[]
    }
    /** Check every path.py:line citation and its backticked quote in Markdown, as JSON. Give exactly one of path and text. The report lists each failing citation with its problem and each table row that holds no citation; passed is true when both lists are empty. A failed check is a report, not an error. */
    "mcp__plugin_python-harness_python-harness__check_citations": {
      /** A Markdown file inside the project, relative to its root. Empty means not given. */
      path?: string
      /** The Markdown to check, verbatim, when it is not a file in the project. Empty means not given. */
      text?: string
    }
    /** Collect mechanical AST facts for Python modules of the project, as JSON. Each module lists its facts by line and kind, with a count per kind; files that cannot be read or parsed are listed under unparsable. The default response is a budgeted summary; request detail=full for facts from the requested paths. Facts are observations, never verdicts. */
    "mcp__plugin_python-harness_python-harness__collect_python_facts": {
      paths: unknown /* $ref #/$defs/ProjectPaths */
      with_function_shapes?: unknown /* $ref #/$defs/FunctionShapes */
      detail?: unknown /* $ref #/$defs/DetailLevel */
      budget?: unknown /* $ref #/$defs/Budget */
    }
    /** Run the project's ruff, ty and pytest checks and return the report as JSON. */
    "mcp__plugin_python-harness_python-harness__gate": {}
    /** Map where the project references the symbols of the given modules, as JSON. Without symbol, each module gets coupling metrics and its symbols grouped by who references them. With symbol, every reference of that one symbol is listed by path and line. The default response is a budgeted summary; request detail=full for references and coupling facts from the requested paths. Resolution is static, so dynamic use is not seen. */
    "mcp__plugin_python-harness_python-harness__map_python_calls": {
      paths: unknown /* $ref #/$defs/ProjectPaths */
      symbol?: unknown /* $ref #/$defs/SymbolReference */ | null
      detail?: unknown /* $ref #/$defs/DetailLevel */
      budget?: unknown /* $ref #/$defs/Budget */
    }
    /** Plan a review surface as import-graph clusters of Python modules, as JSON. Give paths for a codebase surface (the whole project when left out), or diff_base for the modules changed between diff_base and diff_head (HEAD when left out), never both. Each cluster lists its modules, the tests that import them and the other modules that depend on them. */
    "mcp__plugin_python-harness_python-harness__plan_review_surface": {
      paths?: unknown /* $ref #/$defs/ProjectPaths */ | null
      diff_base?: unknown /* $ref #/$defs/Revision */ | null
      diff_head?: unknown /* $ref #/$defs/Revision */ | null
    }
    /** Read one symbol's official documentation as Markdown, one page at a time. The first line names the symbol, its kind, the documentation version, and the source URL; the last line gives the next offset or marks the end of the section. */
    "mcp__plugin_python-harness_python-harness__read_python_docs": {
      version: unknown /* $ref #/$defs/VersionText */
      symbol: unknown /* $ref #/$defs/SymbolName */
      offset?: unknown /* $ref #/$defs/PageOffset */
      max_chars?: unknown /* $ref #/$defs/PageCharacters */
    }
    /** Find official Python standard-library symbols by name for one Python version. Each match is labeled exact, prefix, or approximate; treat approximate matches as guesses and confirm them before relying on them. */
    "mcp__plugin_python-harness_python-harness__search_python_docs": {
      version: unknown /* $ref #/$defs/VersionText */
      query: unknown /* $ref #/$defs/SymbolQuery */
      limit?: unknown /* $ref #/$defs/SearchLimit */
    }
    /** Survey the project and return its mode, domains and layout as JSON. */
    "mcp__plugin_python-harness_python-harness__survey": {}
  }
}

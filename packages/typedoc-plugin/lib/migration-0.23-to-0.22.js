"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.migrateKindString = exports.migrateUrl = exports.migrateGetSetSignature = exports.migrateComment = exports.migrateGroups = void 0;
const typedoc_1 = require("typedoc");
// This file is used to keep compatiblity of the output serialized json between typedoc 0.22 and 0.23 versions.
// Here we migrate the output of 0.23 to the standard of 0.22.
const groupTitle2Kind = {
    Accessors: typedoc_1.ReflectionKind.Accessor,
    Methods: typedoc_1.ReflectionKind.Method,
    Properties: typedoc_1.ReflectionKind.Property,
    Functions: typedoc_1.ReflectionKind.Function,
    Enumerations: typedoc_1.ReflectionKind.Enum,
    Constructors: typedoc_1.ReflectionKind.Constructor,
    Classes: typedoc_1.ReflectionKind.Class,
    Interfaces: typedoc_1.ReflectionKind.Interface,
    Variables: typedoc_1.ReflectionKind.Variable,
    References: typedoc_1.ReflectionKind.Reference,
    Namespaces: typedoc_1.ReflectionKind.Namespace,
    'Enumeration Members': typedoc_1.ReflectionKind.EnumMember,
    'Type Aliases': typedoc_1.ReflectionKind.TypeAlias,
    Projects: typedoc_1.ReflectionKind.Project,
    Modules: typedoc_1.ReflectionKind.Module,
    Enums: typedoc_1.ReflectionKind.Enum,
    Classs: typedoc_1.ReflectionKind.Class,
    Propertys: typedoc_1.ReflectionKind.Property,
    CallSignatures: typedoc_1.ReflectionKind.CallSignature,
    IndexSignatures: typedoc_1.ReflectionKind.IndexSignature,
    ConstructorSignatures: typedoc_1.ReflectionKind.ConstructorSignature,
    Parameters: typedoc_1.ReflectionKind.Parameter,
    TypeLiterals: typedoc_1.ReflectionKind.TypeLiteral,
    TypeParameters: typedoc_1.ReflectionKind.TypeParameter,
    GetSignatures: typedoc_1.ReflectionKind.GetSignature,
    SetSignatures: typedoc_1.ReflectionKind.SetSignature,
    ObjectLiterals: typedoc_1.ReflectionKind.ObjectLiteral,
};
function getKind(title) {
    const kind = groupTitle2Kind[title];
    if (typeof kind === 'undefined') {
        console.warn(`Unknown group title ${title}`);
    }
    return kind;
}
function migrateGroups(groups) {
    for (const group of groups) {
        if (typeof group.kind === 'undefined') {
            const kind = getKind(group.title);
            if (typeof kind !== 'undefined') {
                group.kind = kind;
            }
        }
        if (group.title === 'Enumeration Members') {
            group.title = 'Enumeration members';
        }
        else if (group.title === 'Type Aliases') {
            group.title = 'Type aliases';
        }
    }
}
exports.migrateGroups = migrateGroups;
function migrateComment(comment) {
    if (comment.summary) {
        comment.text = mergeCommentDisplayPart(comment.summary);
        delete comment.summary;
        const migrateRes = migrateShortText(comment.text);
        if (migrateRes.shortText) {
            comment.shortText = migrateRes.shortText;
            comment.text = migrateRes.text;
        }
    }
    else if (comment.text) {
        const migrateRes = migrateShortText(comment.text);
        if (migrateRes.shortText) {
            comment.shortText = migrateRes.shortText;
            comment.text = migrateRes.text;
        }
    }
    if (comment.blockTags) {
        for (const blockTag of comment.blockTags) {
            blockTag.tag = blockTag.tag.slice(1); // remove '@'
            blockTag.tag = blockTag.tag.toLowerCase();
            if (blockTag.content) {
                blockTag.text = mergeCommentDisplayPart(blockTag.content);
                delete blockTag.content;
            }
        }
        comment.tags = comment.blockTags;
        delete comment.blockTags;
    }
}
exports.migrateComment = migrateComment;
function migrateGetSetSignature(accessor) {
    let existComment;
    const signaturesLackComment = [];
    if (accessor.getSignature && !Array.isArray(accessor.getSignature)) {
        if (accessor.getSignature.comment) {
            existComment = accessor.getSignature.comment;
        }
        else {
            signaturesLackComment.push(accessor.getSignature);
        }
        accessor.getSignature = [accessor.getSignature];
    }
    if (accessor.setSignature && !Array.isArray(accessor.setSignature)) {
        if (accessor.setSignature.comment) {
            existComment = accessor.setSignature.comment;
        }
        else {
            signaturesLackComment.push(accessor.setSignature);
        }
        accessor.setSignature = [accessor.setSignature];
    }
    if (existComment) {
        signaturesLackComment.forEach(signature => {
            signature.comment = existComment;
        });
    }
}
exports.migrateGetSetSignature = migrateGetSetSignature;
function migrateUrl(obj) {
    if (obj && obj.url) {
        delete obj.url;
    }
}
exports.migrateUrl = migrateUrl;
function migrateKindString(obj) {
    if (obj && obj.kindString) {
        if (obj.kindString === 'Enumeration Member') {
            obj.kindString = 'Enumeration member';
        }
    }
}
exports.migrateKindString = migrateKindString;
function mergeCommentDisplayPart(commentDisplayPartList) {
    let text = '';
    for (const commentDisplayPart of commentDisplayPartList) {
        if (commentDisplayPart.kind === 'text' || commentDisplayPart.kind === 'code') {
            text += commentDisplayPart.text;
        }
        else if (commentDisplayPart.kind === 'inline-tag') {
            text += `[[${commentDisplayPart.target}]]`;
        }
    }
    return text + '\n';
}
function migrateShortText(text) {
    let shortText;
    const splitText = text.split('\n');
    if (splitText[1] === '' || splitText[1] === '\r') {
        shortText = splitText[0];
        splitText.splice(0, 2);
        text = splitText.join('\n');
    }
    return {
        shortText,
        text,
    };
}
//# sourceMappingURL=migration-0.23-to-0.22.js.map
"use client";

import { useState } from "react";
import { Camera, MapPin, Link2 } from "lucide-react";

export type Member = {
  id: string;
  handle: string;
  bio: string;
  location: string;
  website: string;
  avatar: string;
  following: boolean;
};

export function Avatar({ person }: { person: Member }) {
  return person.avatar ? (
    <img className="avatar" src={person.avatar} alt="" />
  ) : (
    <b aria-hidden="true" className="avatar">
      {person.handle.slice(0, 2).toUpperCase()}
    </b>
  );
}

export function ProfileCard({
  person,
  children,
  posts,
  strategies,
}: {
  person: Member;
  children: React.ReactNode;
  posts: number;
  strategies: number;
}) {
  return (
    <section className="bw-profile">
      <div className="row">
        <Avatar person={person} />
        {children}
      </div>
      <h2>@{person.handle}</h2>
      {person.bio && <p>{person.bio}</p>}
      <div className="line">
        {person.location && (
          <span>
            <MapPin size={15} />
            {person.location}
          </span>
        )}
        {person.website && (
          <a href={person.website} target="_blank" rel="noopener noreferrer">
            <Link2 size={15} />
            {new URL(person.website).hostname}
          </a>
        )}
      </div>
      <small>
        {posts} {posts === 1 ? "post" : "posts"} · {strategies} {strategies === 1 ? "strategy" : "strategies"}
      </small>
    </section>
  );
}

export function ProfileFields({
  person,
  loading,
  setLoading,
}: {
  person: Member;
  loading: boolean;
  setLoading: (v: boolean) => void;
}) {
  const [avatar, setAvatar] = useState(person.avatar);
  const [handle, setHandle] = useState(person.handle);
  const [warning, warn] = useState("");

  async function photo(file: File) {
    warn("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      warn("Choose a JPEG, PNG or WebP up to 5 MB.");
      return;
    }
    setLoading(true);
    try {
      const image = await createImageBitmap(file);
      const square = Math.min(image.width, image.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 192;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c6aff8";
      ctx.fillRect(0, 0, 192, 192);
      ctx.drawImage(
        image,
        (image.width - square) / 2,
        (image.height - square) / 2,
        square,
        square,
        0,
        0,
        192,
        192,
      );
      image.close();
      setAvatar(canvas.toDataURL("image/jpeg", 0.86));
    } catch {
      warn("Could not read this photo. Choose another image.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <div className="line bw-photo">
        <Avatar person={{ ...person, avatar, handle: handle || person.handle }} />
        <label>
          <Camera size={16} />
          {avatar ? "Change photo" : "Upload photo"}
          <input
            type="file"
            className="visually-hidden"
            accept="image/jpeg,image/png,image/webp"
            disabled={loading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void photo(file);
            }}
          />
        </label>
        {avatar && (
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setAvatar("");
              warn("");
            }}
          >
            Remove
          </button>
        )}
        <input type="hidden" name="avatar" value={avatar} />
      </div>
      {loading && <small role="status">Processing photo…</small>}
      {warning && <small role="alert">{warning}</small>}
      <label>
        Username
        <input
          name="handle"
          required
          pattern="[a-zA-Z0-9_]{3,32}"
          maxLength={32}
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          title="Use 3–32 letters, numbers or underscores."
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label>
        Bio
        <textarea maxLength={180} name="bio" placeholder="What do you follow?" defaultValue={person.bio} />
      </label>
      <label>
        Location
        <input name="location" maxLength={60} placeholder="City or region" defaultValue={person.location} />
      </label>
      <label>
        Website
        <input
          name="website"
          type="url"
          maxLength={250}
          placeholder="https://example.com"
          defaultValue={person.website}
        />
      </label>
      <small>
        Your profile is public. Changes apply to this wallet across Discover and Trader Studio.
      </small>
    </>
  );
}

# frozen_string_literal: true
#
# 포스트 본문 사진 속성
require "cgi"

module ImageAttrs
  @sizes = {}

  # 이미지 크기 읽기
  def self.size(path)
    return @sizes[path] if @sizes.key?(path)

    @sizes[path] = begin
      data = File.binread(path, 256 * 1024)
      case File.extname(path).downcase
      when ".avif" then avif_size(data)
      when ".png"  then data[16, 8].unpack("NN") if data[12, 4] == "IHDR"
      when ".jpg", ".jpeg" then jpeg_size(File.binread(path))
      end
    rescue StandardError
      nil
    end
  end

  # AVIF 크기
  def self.avif_size(data)
    best = nil
    offset = 0
    while (i = data.index("ispe", offset))
      w, h = data[i + 8, 8].unpack("NN")
      best = [w, h] if w && h && (best.nil? || w * h > best[0] * best[1])
      offset = i + 4
    end
    if best && (r = data.index("irot")) && data.getbyte(r + 4).to_i.odd?
      best = best.reverse
    end
    best
  end

  def self.jpeg_size(data)
    i = 2
    while i < data.bytesize - 9
      i += 1 while data.getbyte(i) == 0xFF && data.getbyte(i + 1) == 0xFF
      marker = data.getbyte(i + 1)
      length = data[i + 2, 2].unpack1("n")
      if (0xC0..0xCF).cover?(marker) && ![0xC4, 0xC8, 0xCC].include?(marker)
        h, w = data[i + 5, 4].unpack("nn")
        return [w, h]
      end
      i += 2 + length
    end
    nil
  end
end

Jekyll::Hooks.register :posts, :post_render do |doc|
  next if doc.output.nil?

  site   = doc.site
  title  = CGI.escapeHTML(doc.data["title"].to_s)
  photo  = doc.data["lang"] == "en" ? "photo" : "사진"
  count  = 0

  doc.output = doc.output.gsub(/<img\b[^>]*>/) do |tag|
    next tag if tag.include?("img-placeholder")

    src   = tag[/\ssrc="([^"]+)"/, 1]
    local = src&.start_with?("/assets/")
    dims  = nil
    if local
      # URL 디코딩
      path = src.split("?").first.gsub(/%(\h\h)/) { Regexp.last_match(1).hex.chr }.force_encoding("UTF-8")
      dims = ImageAttrs.size(File.join(site.source, path))
    end

    # 마크다운 표시 크기
    px    = ->(name) { tag[/\s#{name}="(\d+(?:\.\d+)?)(?:px)?"/, 1]&.to_f }
    shown = tag[/\swidth="(\d+(?:\.\d+)?(?:px|%)?)"/, 1]
    shown += "px" if shown&.match?(/\d\z/)
    style = if shown
              "width: #{shown}"
            elsif (h = px.("height"))
              dims ? "width: #{(h * dims[0] / dims[1]).round}px" : "width: auto; height: #{h.round}px"
            elsif (pct = tag[/\ssize="(\d+(?:\.\d+)?)%"/, 1])
              if dims.nil?
                "width: auto; max-width: #{pct}%; max-height: #{pct}vh; max-height: #{pct}svh"
              elsif dims[0] >= dims[1]
                "width: #{pct}%"
              else
                "width: auto; height: #{pct}vh; height: #{pct}svh"
              end
            elsif (l = px.("size"))
              if dims
                "width: #{(l * dims[0] / dims.max).round}px"
              else
                "width: auto; max-width: min(#{l.round}px, 100%); max-height: #{l.round}px"
              end
            end
    if style
      tag = tag.gsub(/\s(?:width|height|size)="[^"]*"/, "")
      tag = if tag.match?(/\sstyle="/)
              tag.sub(/\sstyle="/, %( style="#{style}; ))
            else
              tag.sub(/<img\b/, %(<img style="#{style}"))
            end
    end

    next tag unless local
    next tag if tag.match?(/\sloading=/)

    count += 1
    attrs = +' loading="lazy" decoding="async"'
    attrs << %( width="#{dims[0]}" height="#{dims[1]}") if dims && !tag.match?(/\swidth=/)
    tag = tag.sub(/\salt="alt text"/, %( alt="#{title} #{photo} #{count}")) unless title.empty?
    tag.sub(/<img\b/, "<img#{attrs}")
  end
end

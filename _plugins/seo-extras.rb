# frozen_string_literal: true
#
# 검색·공유용 문서 정보
Jekyll::Hooks.register [:pages, :documents], :pre_render do |doc, payload|
  site    = doc.site
  default = site.config["default_lang"] || "en"
  active  = site.respond_to?(:active_lang) ? site.active_lang : default
  lang    = doc.data["rendered_lang"] || doc.data["lang"] || default
  base    = "#{site.config['url']}#{site.config['baseurl']}"
  url     = lang != active || active == default ? "#{base}#{doc.url}" : "#{base}/#{active}#{doc.url}"
  doc.data["canonical_url"] = url
  payload["page"]["canonical_url"] = url if payload["page"].is_a?(Hash)
end

Jekyll::Hooks.register :site, :post_read, priority: :high do |site|
  default_lang = site.config["default_lang"] || "en"
  docs = site.collections.values.flat_map(&:docs) + site.pages
  key  = ->(doc) { doc.data["page_id"] || doc.url }

  langs = Hash.new { |h, k| h[k] = [] }
  docs.each { |doc| langs[key.(doc)] |= [doc.data["lang"] || default_lang] }

  og_dir = File.join(site.source, "assets", "og")
  docs.each do |doc|
    doc.data["translations"] = langs[key.(doc)].sort

    next if doc.data["image"]
    banner = doc.data["banner"]
    banner = banner["image"] if banner.is_a?(Hash)
    name   = banner.is_a?(String) && !banner.empty? ? File.basename(File.dirname(banner)) : "home"
    if File.exist?(File.join(og_dir, "#{name}.jpg"))
      doc.data["image"] = "/assets/og/#{name}.jpg"
    elsif banner.is_a?(String) && !banner.empty?
      doc.data["image"] = banner
    end
  end
end

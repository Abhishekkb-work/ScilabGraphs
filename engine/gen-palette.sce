// Lists every block in Scilab's own palettes, with its default size, ports and parameters.
mode(-1); lines(0); swlib = lib("/opt/sw"); loadXcosLibs();
doc = xmlRead(SCI + "/modules/xcos/etc/palettes.xml");
nodes = xmlXPath(doc, "//node[block]"); out = list(); bad = [];
for i = 1:nodes.size
    n = nodes(i); name = n.attributes.name;
    if name == "Recently Used Blocks" then continue; end
    p = struct("name", name, "blocks", list());
    bl = xmlXPath(n, "./block");
    for j = 1:bl.size
        g = bl(j).attributes.name;
        if execstr("o = " + g + "(""define"");", "errcatch") <> 0 then
            bad($ + 1) = g; continue
        end
        if typeof(o) == "Block" then
            b = sw_xblock(o, 0); b.w = b.w * 20; b.h = b.h * 20;
            p.blocks($ + 1) = b;
        end
    end
    out($ + 1) = p;
end
x = list();
for g = ["SPLIT_f" "CLKSPLIT_f" "IMPSPLIT_f"]
    execstr("o = " + g + "(""define"");");
    b = sw_xblock(o, 0); b.w = 8; b.h = 8; x($ + 1) = b;
end
toJSON(struct("splits", x, "palettes", out, "failed", list(bad')), "/out/palettes.json");
mprintf("palettes %d, failed %d: %s\n", length(out), size(bad, "*"), strcat(["" bad(:)'], " "));
exit(0);

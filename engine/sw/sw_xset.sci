function r = sw_xset(q)
    d = fromJSON(q.json, "file");
    base = [];
    if d.block.ref > 0 then base = xcosDiagramToScilab(d.block.base); end
    o = sw_xeval(sw_xmake(d.block, base), d.context(:));
    r = sw_xblock(o, d.block.ref);
endfunction

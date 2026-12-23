function r = sw_xexport(q)
    p = "/run/sw/diagram.svg";
    xcosDiagramExport(sw_xbuild(q.json), p);
    r = struct("path", p);
endfunction

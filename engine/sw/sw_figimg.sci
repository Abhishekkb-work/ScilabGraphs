function r = sw_figimg(q)
    f = sw_handle(q.fid);
    p = "/run/sw/img." + q.format;
    select q.format
    case "png" then xs2png(f, p);
    case "svg" then xs2svg(f, p);
    case "pdf" then xs2pdf(f, p);
    else error("Unknown image format.");
    end
    r = struct("path", p);
endfunction
